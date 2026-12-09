import crypto from "node:crypto";
import type { PasskeyDto } from "@kart/shared";
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { AppError } from "../../common/errors/AppError.js";
import { env } from "../../config/env.js";
import { valkey } from "../../lib/clients.js";
import { authRepository } from "./auth.repository.js";
import { issueSessionTokens, toAuthUser, type RequestDeviceMeta } from "./auth.service.js";

const CHALLENGE_TTL_SECONDS = 300;

function getAllowedOrigins(): string[] {
  return env.AUTH_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);
}

export const passkeyService = {
  async listPasskeys(userId: string): Promise<PasskeyDto[]> {
    const rows = await authRepository.listPasskeys(userId);
    return rows.map((row) => ({
      id: row.id,
      credentialId: row.credentialId,
      friendlyName: row.friendlyName,
      deviceType: row.deviceType,
      backedUp: row.backedUp,
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    }));
  },

  async getRegistrationOptions(userId: string) {
    const user = await authRepository.findUserById(userId);
    if (!user) throw AppError.notFound("User not found");

    const existing = await authRepository.listPasskeys(userId);
    const options = await generateRegistrationOptions({
      rpName: "Kart",
      rpID: env.AUTH_RP_ID,
      userName: user.email,
      userDisplayName: user.name ?? user.email,
      attestationType: "none",
      excludeCredentials: existing.map((cred) => ({
        id: cred.credentialId,
        transports: cred.transports as AuthenticatorTransport[],
      })),
      authenticatorSelection: {
        residentKey: "preferred",
        userVerification: "preferred",
      },
    });

    if (valkey.status === "wait") await valkey.connect();
    await valkey.set(`webauthn:reg:${userId}`, options.challenge, "EX", CHALLENGE_TTL_SECONDS);
    return options;
  },

  async verifyRegistration(
    userId: string,
    rawResponse: Record<string, unknown>,
    friendlyName?: string
  ): Promise<PasskeyDto> {
    if (valkey.status === "wait") await valkey.connect();
    const expectedChallenge = await valkey.get(`webauthn:reg:${userId}`);
    if (!expectedChallenge) {
      throw AppError.badRequest("Passkey registration challenge expired or missing");
    }

    const verification = await verifyRegistrationResponse({
      response: rawResponse as unknown as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin: getAllowedOrigins(),
      expectedRPID: env.AUTH_RP_ID,
      requireUserVerification: false,
    });

    if (!verification.verified || !verification.registrationInfo) {
      throw AppError.badRequest("Passkey verification failed");
    }

    await valkey.del(`webauthn:reg:${userId}`);

    const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
    const saved = await authRepository.createPasskey({
      userId,
      credentialId: credential.id,
      publicKey: Buffer.from(credential.publicKey).toString("base64url"),
      counter: credential.counter,
      deviceType: credentialDeviceType,
      backedUp: credentialBackedUp,
      transports: credential.transports ?? [],
      friendlyName: friendlyName?.trim() || "Device Passkey",
    });

    return {
      id: saved.id,
      credentialId: saved.credentialId,
      friendlyName: saved.friendlyName,
      deviceType: saved.deviceType,
      backedUp: saved.backedUp,
      createdAt: saved.createdAt.toISOString(),
      lastUsedAt: null,
    };
  },

  async getAuthenticationOptions(email?: string) {
    const allowCredentials = email
      ? (await authRepository.listPasskeysByEmail(email.trim().toLowerCase())).map((cred) => ({
          id: cred.credentialId,
          transports: cred.transports as AuthenticatorTransport[],
        }))
      : undefined;

    const options = await generateAuthenticationOptions({
      rpID: env.AUTH_RP_ID,
      allowCredentials,
      userVerification: "preferred",
    });

    const challengeId = crypto.randomUUID();
    if (valkey.status === "wait") await valkey.connect();
    await valkey.set(
      `webauthn:auth:${challengeId}`,
      options.challenge,
      "EX",
      CHALLENGE_TTL_SECONDS
    );

    return { challengeId, options };
  },

  async verifyAuthentication(
    challengeId: string,
    rawResponse: Record<string, unknown>,
    meta: RequestDeviceMeta
  ) {
    if (valkey.status === "wait") await valkey.connect();
    const expectedChallenge = await valkey.get(`webauthn:auth:${challengeId}`);
    if (!expectedChallenge) {
      throw AppError.badRequest("Passkey login challenge expired or invalid");
    }

    const response = rawResponse as unknown as AuthenticationResponseJSON;
    const credRow = await authRepository.findPasskeyByCredentialId(response.id);
    if (!credRow) {
      throw AppError.unauthorized("Unrecognized passkey credential");
    }

    const verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: getAllowedOrigins(),
      expectedRPID: env.AUTH_RP_ID,
      credential: {
        id: credRow.credentialId,
        publicKey: new Uint8Array(Buffer.from(credRow.publicKey, "base64url")),
        counter: credRow.counter,
        transports: credRow.transports as AuthenticatorTransport[],
      },
      requireUserVerification: false,
    });

    if (!verification.verified) {
      throw AppError.unauthorized("Passkey assertion failed");
    }

    await valkey.del(`webauthn:auth:${challengeId}`);
    await authRepository.updatePasskeyCounter(
      credRow.id,
      verification.authenticationInfo.newCounter
    );

    const userRow = await authRepository.findUserById(credRow.userId);
    if (!userRow) {
      throw AppError.unauthorized("User account not found");
    }

    return issueSessionTokens(toAuthUser(userRow), meta);
  },

  async deletePasskey(userId: string, passkeyId: string): Promise<void> {
    const deleted = await authRepository.deletePasskey(userId, passkeyId);
    if (!deleted) {
      throw AppError.notFound("Passkey not found");
    }
  },
};
