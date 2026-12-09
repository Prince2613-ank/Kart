import {
  CreateOAuthClientRequestSchema,
  OAuthTokenRequestSchema,
  PasskeyLoginOptionsRequestSchema,
  SendOtpRequestSchema,
  VerifyOtpRequestSchema,
  VerifyPasskeyLoginSchema,
  VerifyPasskeyRegistrationSchema,
} from "@kart/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  requireRole,
  signGatewayContext,
  verifyBearerTokenWithRevocation,
  verifyJwt,
} from "../../common/middleware/authGuard.js";
import { env } from "../../config/env.js";
import { authService, type RequestDeviceMeta } from "./auth.service.js";
import { getPublicJwks, verifyAccessJwt } from "./jwks.js";
import { oauthService } from "./oauth.service.js";
import { passkeyService } from "./passkey.service.js";

const REFRESH_COOKIE_NAME = "kart_refresh_token";
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

const SessionIdParamSchema = z.object({
  sessionId: z.string().uuid("Invalid session ID"),
});

const PasskeyIdParamSchema = z.object({
  passkeyId: z.string().uuid("Invalid passkey ID"),
});

const ClientIdParamSchema = z.object({
  clientId: z.string().uuid("Invalid OAuth client ID"),
});

function getDeviceMeta(req: FastifyRequest, deviceId?: string): RequestDeviceMeta {
  const fwd = req.headers["x-forwarded-for"];
  const ip = typeof fwd === "string" ? (fwd.split(",")[0]?.trim() ?? req.ip) : req.ip || null;
  const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null;
  return {
    ipAddress: ip,
    userAgent: ua,
    deviceId:
      deviceId ??
      (typeof req.headers["x-device-id"] === "string" ? req.headers["x-device-id"] : undefined),
  };
}

function setRefreshCookie(req: FastifyRequest, reply: FastifyReply, refreshToken: string) {
  const isHttps =
    req.protocol === "https" ||
    String(req.headers["x-forwarded-proto"] ?? "").toLowerCase() === "https";
  reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production" && isHttps,
    path: "/",
    maxAge: REFRESH_COOKIE_MAX_AGE,
  });
}

export async function authRoutes(app: FastifyInstance) {
  // Asymmetric RS256 JWKS & OIDC Discovery Metadata
  app.get("/.well-known/jwks.json", async (_req, reply) => {
    reply.header("Cache-Control", "public, max-age=300");
    return getPublicJwks();
  });

  app.get("/.well-known/openid-configuration", async (req) => {
    const base = `${req.protocol}://${req.hostname}`;
    return {
      issuer: "https://auth.kart.local",
      jwks_uri: `${base}/.well-known/jwks.json`,
      token_endpoint: `${base}/api/v1/oauth/token`,
      grant_types_supported: ["client_credentials"],
      id_token_signing_alg_values_supported: ["RS256"],
    };
  });

  // Internal edge forward-auth introspection endpoint (called by Apache APISIX gateway)
  app.route({
    method: ["GET", "POST"],
    url: "/api/v1/internal/auth/introspect",
    handler: async (req, reply) => {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return reply.code(401).send({ error: "Missing Bearer token" });
      }
      const token = authHeader.slice("Bearer ".length).trim();
      const user = await verifyBearerTokenWithRevocation(token);
      const timestamp = String(Date.now());
      const sessionId = user.sessionId ?? "";
      const scopes = (user.scopes ?? []).join(" ");
      const sig = signGatewayContext({
        timestamp,
        userId: user.id,
        email: user.email,
        role: user.role,
        sessionId,
        scopes,
      });

      reply.header("X-User-Id", user.id);
      reply.header("X-User-Email", user.email);
      reply.header("X-User-Role", user.role);
      reply.header("X-Session-Id", sessionId);
      reply.header("X-Auth-Scopes", scopes);
      reply.header("X-Gateway-Timestamp", timestamp);
      reply.header("X-Gateway-Sig", sig);
      return reply.code(200).send({ active: true, user });
    },
  });

  // Free Open-Source Proof-of-Work Challenge (Altcha)
  app.get("/api/v1/auth/altcha/challenge", async () => {
    return authService.createAltchaChallenge();
  });

  app.post("/api/v1/auth/otp/send", async (req, reply) => {
    const parsed = SendOtpRequestSchema.parse(req.body);
    const result = await authService.sendOtp(parsed, getDeviceMeta(req, parsed.deviceId));
    return reply.code(200).send(result);
  });

  app.post("/api/v1/auth/otp/verify", async (req, reply) => {
    const parsed = VerifyOtpRequestSchema.parse(req.body);
    const { session, refreshToken } = await authService.verifyOtp(
      parsed,
      getDeviceMeta(req, parsed.deviceId)
    );
    setRefreshCookie(req, reply, refreshToken);
    return reply.code(200).send(session);
  });

  app.post("/api/v1/auth/refresh", async (req, reply) => {
    const rawRefresh = req.cookies[REFRESH_COOKIE_NAME];
    const { session, refreshToken } = await authService.refreshSession(
      rawRefresh,
      getDeviceMeta(req)
    );
    setRefreshCookie(req, reply, refreshToken);
    return reply.code(200).send(session);
  });

  app.post("/api/v1/auth/logout", async (req, reply) => {
    const rawRefresh = req.cookies[REFRESH_COOKIE_NAME];
    let accessJti: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith("Bearer ")) {
      try {
        const payload = await verifyAccessJwt(authHeader.slice("Bearer ".length).trim());
        accessJti = typeof payload.jti === "string" ? payload.jti : undefined;
      } catch {
        // Ignore expired/invalid access token on logout
      }
    }

    await authService.logout(rawRefresh, accessJti);
    reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/" });
    return reply.code(200).send({ message: "Logged out" });
  });

  app.get("/api/v1/auth/me", { preHandler: verifyJwt }, async (req) => {
    const user = await authService.getMe(req.authUser!.id);
    return {
      user,
      authContext: {
        method: req.authUser!.authMethod ?? "jwt",
        sessionId: req.authUser!.sessionId ?? null,
      },
    };
  });

  // Multi-Device Session Registry
  app.get("/api/v1/auth/sessions", { preHandler: verifyJwt }, async (req) => {
    const sessions = await authService.listSessions(req.authUser!.id, req.authUser!.sessionId);
    return { sessions };
  });

  app.delete("/api/v1/auth/sessions/:sessionId", { preHandler: verifyJwt }, async (req) => {
    const { sessionId } = SessionIdParamSchema.parse(req.params);
    await authService.revokeSession(req.authUser!.id, sessionId);
    return { message: "Device session revoked" };
  });

  app.delete("/api/v1/auth/sessions", { preHandler: verifyJwt }, async (req, reply) => {
    const result = await authService.revokeAllSessions(req.authUser!.id);
    reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/" });
    return result;
  });

  // WebAuthn / FIDO2 Passkeys
  app.get("/api/v1/auth/passkeys", { preHandler: verifyJwt }, async (req) => {
    const passkeys = await passkeyService.listPasskeys(req.authUser!.id);
    return { passkeys };
  });

  app.post("/api/v1/auth/passkeys/register/options", { preHandler: verifyJwt }, async (req) => {
    return passkeyService.getRegistrationOptions(req.authUser!.id);
  });

  app.post(
    "/api/v1/auth/passkeys/register/verify",
    { preHandler: verifyJwt },
    async (req, reply) => {
      const parsed = VerifyPasskeyRegistrationSchema.parse(req.body);
      const passkey = await passkeyService.verifyRegistration(
        req.authUser!.id,
        parsed.response,
        parsed.friendlyName
      );
      return reply.code(201).send({ passkey });
    }
  );

  app.delete("/api/v1/auth/passkeys/:passkeyId", { preHandler: verifyJwt }, async (req) => {
    const { passkeyId } = PasskeyIdParamSchema.parse(req.params);
    await passkeyService.deletePasskey(req.authUser!.id, passkeyId);
    return { message: "Passkey removed" };
  });

  app.post("/api/v1/auth/passkeys/login/options", async (req) => {
    const parsed = PasskeyLoginOptionsRequestSchema.parse(req.body ?? {});
    return passkeyService.getAuthenticationOptions(parsed.email);
  });

  app.post("/api/v1/auth/passkeys/login/verify", async (req, reply) => {
    const parsed = VerifyPasskeyLoginSchema.parse(req.body);
    const { session, refreshToken } = await passkeyService.verifyAuthentication(
      parsed.challengeId,
      parsed.response,
      getDeviceMeta(req, parsed.deviceId)
    );
    setRefreshCookie(req, reply, refreshToken);
    return reply.code(200).send(session);
  });

  // Seller / Marketplace Partner OAuth 2.0 (client_credentials)
  app.post("/api/v1/oauth/token", async (req) => {
    const parsed = OAuthTokenRequestSchema.parse(req.body);
    return oauthService.exchangeClientCredentials(parsed);
  });

  const sellerGuard = requireRole("SELLER", "ADMIN");

  app.get("/api/v1/seller/oauth-clients", { preHandler: sellerGuard }, async (req) => {
    const clients = await oauthService.listSellerClients(req.authUser!.id);
    return { clients };
  });

  app.post("/api/v1/seller/oauth-clients", { preHandler: sellerGuard }, async (req, reply) => {
    const parsed = CreateOAuthClientRequestSchema.parse(req.body);
    const created = await oauthService.createSellerClient(req.authUser!.id, parsed);
    return reply.code(201).send(created);
  });

  app.delete("/api/v1/seller/oauth-clients/:clientId", { preHandler: sellerGuard }, async (req) => {
    const { clientId } = ClientIdParamSchema.parse(req.params);
    await oauthService.revokeSellerClient(req.authUser!.id, clientId);
    return { message: "OAuth client revoked" };
  });

  // RBAC Verification Route (Seller/Admin only)
  app.get(
    "/api/v1/auth/seller-check",
    { preHandler: requireRole("SELLER", "ADMIN") },
    async (req) => ({
      ok: true,
      message: "Seller/Admin access granted",
      user: req.authUser,
    })
  );
}
