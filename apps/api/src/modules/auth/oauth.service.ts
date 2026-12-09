import crypto from "node:crypto";
import type {
  CreateOAuthClientRequest,
  CreateOAuthClientResponse,
  OAuthClientDto,
  OAuthScope,
  OAuthTokenRequest,
  OAuthTokenResponse,
} from "@kart/shared";
import { AppError } from "../../common/errors/AppError.js";
import { authRepository } from "./auth.repository.js";
import { signAccessJwt } from "./jwks.js";

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(secret, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifySecret(secret: string, storedHash: string): boolean {
  const [salt, hashHex] = storedHash.split(":");
  if (!salt || !hashHex) return false;
  const candidate = crypto.scryptSync(secret, salt, 64);
  const expected = Buffer.from(hashHex, "hex");
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function toDto(row: {
  id: string;
  name: string;
  clientId: string;
  scopes: string[];
  isActive: boolean;
  lastUsedAt: Date | null;
  createdAt: Date;
}): OAuthClientDto {
  return {
    id: row.id,
    name: row.name,
    clientId: row.clientId,
    scopes: row.scopes as OAuthScope[],
    isActive: row.isActive,
    lastUsedAt: row.lastUsedAt ? row.lastUsedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export const oauthService = {
  async listSellerClients(userId: string): Promise<OAuthClientDto[]> {
    const seller = await authRepository.findSellerByUserId(userId);
    if (!seller) {
      throw AppError.forbidden("Seller profile not found for this account");
    }
    const rows = await authRepository.listOAuthClients(seller.id);
    return rows.map(toDto);
  },

  async createSellerClient(
    userId: string,
    input: CreateOAuthClientRequest
  ): Promise<CreateOAuthClientResponse> {
    const seller = await authRepository.findSellerByUserId(userId);
    if (!seller) {
      throw AppError.forbidden("Seller profile not found for this account");
    }

    const clientId = `kart_cli_${crypto.randomBytes(8).toString("hex")}`;
    const clientSecret = `kart_sec_${crypto.randomBytes(24).toString("base64url")}`;
    const clientSecretHash = hashSecret(clientSecret);

    const created = await authRepository.createOAuthClient({
      sellerId: seller.id,
      userId,
      name: input.name,
      clientId,
      clientSecretHash,
      scopes: input.scopes,
    });

    return {
      ...toDto(created),
      clientSecret,
    };
  },

  async revokeSellerClient(userId: string, clientRowId: string): Promise<void> {
    const seller = await authRepository.findSellerByUserId(userId);
    if (!seller) {
      throw AppError.forbidden("Seller profile not found for this account");
    }
    const revoked = await authRepository.revokeOAuthClient(seller.id, clientRowId);
    if (!revoked) {
      throw AppError.notFound("OAuth client not found");
    }
  },

  async exchangeClientCredentials(input: OAuthTokenRequest): Promise<OAuthTokenResponse> {
    const client = await authRepository.findOAuthClientByClientId(input.client_id);
    if (
      !client ||
      !client.isActive ||
      !verifySecret(input.client_secret, client.clientSecretHash)
    ) {
      throw AppError.unauthorized("Invalid client_id or client_secret");
    }

    const user = await authRepository.findUserById(client.userId);
    if (!user) {
      throw AppError.unauthorized("Associated seller user no longer exists");
    }

    const allowedScopes = new Set(client.scopes);
    const requestedScopes = input.scope ? input.scope.split(/\s+/).filter(Boolean) : client.scopes;

    if (requestedScopes.length === 0 || requestedScopes.some((s) => !allowedScopes.has(s))) {
      throw AppError.forbidden("Requested scope exceeds client entitlements");
    }

    await authRepository.touchOAuthClient(client.id);

    const scopeStr = requestedScopes.join(" ");
    const jti = crypto.randomUUID();
    const accessToken = await signAccessJwt(
      {
        email: user.email,
        role: user.role,
        scope: scopeStr,
        client_id: client.clientId,
        token_use: "oauth_client",
      },
      user.id,
      jti,
      "1h"
    );

    return {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 3600,
      scope: scopeStr,
    };
  },
};
