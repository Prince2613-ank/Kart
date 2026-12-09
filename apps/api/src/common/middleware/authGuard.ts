import crypto from "node:crypto";
import type { UserRole } from "@kart/shared";
import type { FastifyRequest } from "fastify";
import { env } from "../../config/env.js";
import { valkey } from "../../lib/clients.js";
import { verifyAccessJwt } from "../../modules/auth/jwks.js";
import { AppError } from "../errors/AppError.js";

export interface RequestAuthUser {
  id: string;
  email: string;
  role: UserRole;
  sessionId?: string;
  jti?: string;
  scopes?: string[];
  authMethod?: "jwt" | "gateway" | "oauth";
}

declare module "fastify" {
  interface FastifyRequest {
    authUser?: RequestAuthUser;
  }
}

const GATEWAY_REPLAY_WINDOW_MS = 60_000;

export function signGatewayContext(input: {
  timestamp: string;
  userId: string;
  email: string;
  role: UserRole;
  sessionId: string;
  scopes: string;
}): string {
  const payload = `${input.timestamp}:${input.userId}:${input.email}:${input.role}:${input.sessionId}:${input.scopes}`;
  return crypto.createHmac("sha256", env.GATEWAY_HMAC_SECRET).update(payload).digest("hex");
}

function tryVerifySignedGatewayHeaders(req: FastifyRequest): RequestAuthUser | null {
  const userId = req.headers["x-user-id"];
  const email = req.headers["x-user-email"];
  const role = req.headers["x-user-role"];
  const tsHeader = req.headers["x-gateway-timestamp"];
  const sigHeader = req.headers["x-gateway-sig"];
  const sessionId =
    typeof req.headers["x-session-id"] === "string" ? req.headers["x-session-id"] : "";
  const scopesHeader =
    typeof req.headers["x-auth-scopes"] === "string" ? req.headers["x-auth-scopes"] : "";

  if (
    typeof userId !== "string" ||
    typeof email !== "string" ||
    typeof role !== "string" ||
    typeof tsHeader !== "string" ||
    typeof sigHeader !== "string"
  ) {
    return null;
  }

  const tsNum = Number(tsHeader);
  if (!Number.isFinite(tsNum) || Math.abs(Date.now() - tsNum) > GATEWAY_REPLAY_WINDOW_MS) {
    throw AppError.unauthorized("Expired gateway authentication signature");
  }

  const expected = signGatewayContext({
    timestamp: tsHeader,
    userId,
    email,
    role: role as UserRole,
    sessionId,
    scopes: scopesHeader,
  });

  const sigBuf = Buffer.from(sigHeader, "hex");
  const expBuf = Buffer.from(expected, "hex");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw AppError.unauthorized("Invalid gateway authentication signature");
  }

  const scopes = scopesHeader ? scopesHeader.split(" ").filter(Boolean) : undefined;
  return {
    id: userId,
    email,
    role: role as UserRole,
    sessionId: sessionId || undefined,
    scopes,
    authMethod: "gateway",
  };
}

export async function verifyBearerTokenWithRevocation(token: string): Promise<RequestAuthUser> {
  try {
    const payload = await verifyAccessJwt(token);
    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.role !== "string"
    ) {
      throw AppError.unauthorized("Invalid token claims");
    }

    const jti = typeof payload.jti === "string" ? payload.jti : undefined;
    if (jti) {
      if (valkey.status === "wait") await valkey.connect();
      const revoked = await valkey.get(`revoked_jti:${jti}`);
      if (revoked) {
        throw AppError.unauthorized("Session token has been revoked");
      }
    }

    const scopes =
      typeof payload.scope === "string" ? payload.scope.split(" ").filter(Boolean) : undefined;
    const isOAuth = payload.token_use === "oauth_client";

    return {
      id: payload.sub,
      email: payload.email,
      role: payload.role as UserRole,
      sessionId: typeof payload.sid === "string" ? payload.sid : undefined,
      jti,
      scopes,
      authMethod: isOAuth ? "oauth" : "jwt",
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw AppError.unauthorized("Access token is invalid or expired");
  }
}

export async function verifyJwt(req: FastifyRequest): Promise<void> {
  // Trust APISIX-forwarded identity ONLY when accompanied by valid HMAC gateway signature.
  // Any client attempting to spoof X-User-Id directly will fail signature verification or lack header.
  const gatewayUser = tryVerifySignedGatewayHeaders(req);
  if (gatewayUser) {
    req.authUser = gatewayUser;
    return;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw AppError.unauthorized("Missing or invalid Authorization header");
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    throw AppError.unauthorized("Empty Bearer token");
  }

  req.authUser = await verifyBearerTokenWithRevocation(token);
}

export function requireRole(...allowedRoles: UserRole[]) {
  return async (req: FastifyRequest): Promise<void> => {
    await verifyJwt(req);
    if (!req.authUser || !allowedRoles.includes(req.authUser.role)) {
      throw AppError.forbidden(`Requires one of roles: ${allowedRoles.join(", ")}`);
    }
  };
}

export function requireScope(...requiredScopes: string[]) {
  return async (req: FastifyRequest): Promise<void> => {
    await verifyJwt(req);
    const user = req.authUser;
    if (!user) throw AppError.unauthorized("Missing authenticated user");

    // Interactive seller/admin console tokens carry full user session permissions
    if (user.authMethod !== "oauth" && (user.role === "SELLER" || user.role === "ADMIN")) {
      return;
    }

    const granted = new Set(user.scopes ?? []);
    const missing = requiredScopes.filter((s) => !granted.has(s));
    if (missing.length > 0) {
      throw AppError.forbidden(`Missing required OAuth scope(s): ${missing.join(", ")}`);
    }
  };
}
