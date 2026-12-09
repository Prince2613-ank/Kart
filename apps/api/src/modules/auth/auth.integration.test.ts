import crypto from "node:crypto";
import { solveChallenge, type Challenge } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/sha";
import { eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { identityDb as db } from "../../db/client.js";
import { oauthClients, sellers, userSessions, users } from "../../db/schema/index.js";
import { valkey } from "../../lib/clients.js";
import { buildServer } from "../../server.js";
import { authService } from "./auth.service.js";

describe("Flipkart-grade auth: RS256 JWKS, Lua rate limit + Altcha, sessions, gateway HMAC & OAuth2", () => {
  let app: FastifyInstance;
  const cleanupUserIds: string[] = [];
  const cleanupEmails: string[] = [];

  beforeAll(async () => {
    app = await buildServer();
    await app.ready();
  });

  afterAll(async () => {
    for (const email of cleanupEmails) {
      await valkey.del(
        `otp:${email}`,
        `otp_attempts:${email}`,
        `otp_risk:${email}`,
        `rl:otp:email:${email}`,
        `pwd_fail:${email}`
      );
    }
    for (const userId of cleanupUserIds) {
      await db.delete(oauthClients).where(eq(oauthClients.userId, userId));
      await db.delete(userSessions).where(eq(userSessions.userId, userId));
      await db.delete(sellers).where(eq(sellers.userId, userId));
      await db.delete(users).where(eq(users.id, userId));
    }
    await app.close();
  });

  it("publishes RS256 JWKS, tracks multi-device sessions, and revokes stolen access tokens immediately", async () => {
    const email = `auth.sessions.${crypto.randomUUID().slice(0, 8)}@kart.local`;
    cleanupEmails.push(email);

    const [createdUser] = await db
      .insert(users)
      .values({ email, name: "Session Tester", role: "CUSTOMER" })
      .returning();
    cleanupUserIds.push(createdUser!.id);

    // 1. Check /.well-known/jwks.json
    const jwksRes = await app.inject({ method: "GET", url: "/.well-known/jwks.json" });
    expect(jwksRes.statusCode).toBe(200);
    const jwksBody = jwksRes.json() as { keys: Array<{ alg: string; kty: string; kid: string }> };
    expect(jwksBody.keys[0]?.alg).toBe("RS256");
    expect(jwksBody.keys[0]?.kty).toBe("RSA");

    // 2. Create two separate device sessions
    const s1 = await authService.verifyOtp(
      { email, otp: await issueDeterministicOtp(email) },
      { ipAddress: "127.0.0.1", userAgent: "Mozilla/5.0 Chrome/125 Windows", deviceId: "dev-win" }
    );
    const s2 = await authService.verifyOtp(
      { email, otp: await issueDeterministicOtp(email) },
      { ipAddress: "127.0.0.2", userAgent: "Mozilla/5.0 Firefox/130 Linux", deviceId: "dev-linux" }
    );

    // List active sessions from device 1
    const listRes = await app.inject({
      method: "GET",
      url: "/api/v1/auth/sessions",
      headers: { authorization: `Bearer ${s1.session.accessToken}` },
    });
    expect(listRes.statusCode).toBe(200);
    const listBody = listRes.json() as {
      sessions: Array<{ id: string; deviceId: string; isCurrent: boolean }>;
    };
    expect(listBody.sessions.length).toBe(2);
    const dev2Session = listBody.sessions.find((s) => s.deviceId === "dev-linux");
    expect(dev2Session).toBeTruthy();

    // Device 1 revokes Device 2 -> Device 2 access JWT must be rejected immediately (401)
    const revRes = await app.inject({
      method: "DELETE",
      url: `/api/v1/auth/sessions/${dev2Session!.id}`,
      headers: { authorization: `Bearer ${s1.session.accessToken}` },
    });
    expect(revRes.statusCode).toBe(200);

    const dev2MeRes = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${s2.session.accessToken}` },
    });
    expect(dev2MeRes.statusCode).toBe(401);

    const dev1MeRes = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: { authorization: `Bearer ${s1.session.accessToken}` },
    });
    expect(dev1MeRes.statusCode).toBe(200);
  });

  it("blocks header spoofing and trusts signed gateway introspection context", async () => {
    const email = `auth.gateway.${crypto.randomUUID().slice(0, 8)}@kart.local`;
    cleanupEmails.push(email);

    const [createdUser] = await db
      .insert(users)
      .values({ email, name: "Gateway Tester", role: "CUSTOMER" })
      .returning();
    cleanupUserIds.push(createdUser!.id);

    const { session } = await authService.verifyOtp(
      { email, otp: await issueDeterministicOtp(email) },
      { ipAddress: "127.0.0.1", userAgent: "Vitest", deviceId: "dev-gw" }
    );

    // 1. Direct header spoof without valid HMAC must fail 401
    const spoofRes = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: {
        "x-user-id": createdUser!.id,
        "x-user-email": email,
        "x-user-role": "ADMIN",
      },
    });
    expect(spoofRes.statusCode).toBe(401);

    // 2. Introspect via APISIX forward-auth endpoint and forward signed headers
    const introspectRes = await app.inject({
      method: "GET",
      url: "/api/v1/internal/auth/introspect",
      headers: { authorization: `Bearer ${session.accessToken}` },
    });
    expect(introspectRes.statusCode).toBe(200);

    const gwMeRes = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: {
        "x-user-id": String(introspectRes.headers["x-user-id"]),
        "x-user-email": String(introspectRes.headers["x-user-email"]),
        "x-user-role": String(introspectRes.headers["x-user-role"]),
        "x-session-id": String(introspectRes.headers["x-session-id"]),
        "x-auth-scopes": String(introspectRes.headers["x-auth-scopes"]),
        "x-gateway-timestamp": String(introspectRes.headers["x-gateway-timestamp"]),
        "x-gateway-sig": String(introspectRes.headers["x-gateway-sig"]),
      },
    });
    expect(gwMeRes.statusCode).toBe(200);
    const body = gwMeRes.json() as { authContext: { method: string } };
    expect(body.authContext.method).toBe("gateway");
  });

  it("enforces Lua OTP step-up Altcha proof-of-work and single-use replay protection", async () => {
    const email = `auth.pow.${crypto.randomUUID().slice(0, 8)}@kart.local`;
    cleanupEmails.push(email);
    await valkey.del(`otp_risk:${email}`, `rl:otp:email:${email}`, "rl:otp:ip:10.10.99.99");

    for (let i = 0; i < 3; i++) {
      const ok = await app.inject({
        method: "POST",
        url: "/api/v1/auth/otp/send",
        headers: { "x-forwarded-for": "10.10.99.99" },
        payload: { email },
      });
      expect(ok.statusCode).toBe(200);
    }

    // 4th attempt triggers STEP_UP_REQUIRED with Altcha challenge
    const stepUpRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/otp/send",
      headers: { "x-forwarded-for": "10.10.99.99" },
      payload: { email },
    });
    expect(stepUpRes.statusCode).toBe(429);
    const stepUpBody = stepUpRes.json() as {
      error: { code: string; details: { challenge: Challenge } };
    };
    expect(stepUpBody.error.code).toBe("STEP_UP_REQUIRED");

    const challenge = stepUpBody.error.details.challenge;
    const solution = await solveChallenge({ challenge, deriveKey });
    expect(solution).not.toBeNull();

    const altchaPayload = Buffer.from(JSON.stringify({ challenge, solution })).toString("base64");
    const solvedRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/otp/send",
      headers: { "x-forwarded-for": "10.10.99.99" },
      payload: { email, altchaPayload },
    });
    expect(solvedRes.statusCode).toBe(200);

    // Replaying the exact same PoW solution must fail
    const replayRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/otp/send",
      headers: { "x-forwarded-for": "10.10.99.99" },
      payload: { email, altchaPayload },
    });
    expect(replayRes.statusCode).toBe(400);
  });

  it("issues scoped OAuth 2.0 seller client_credentials tokens and enforces route scopes", async () => {
    const email = `auth.oauth.${crypto.randomUUID().slice(0, 8)}@kart.local`;
    cleanupEmails.push(email);

    const [sellerUser] = await db
      .insert(users)
      .values({ email, name: "OAuth Seller", role: "SELLER" })
      .returning();
    cleanupUserIds.push(sellerUser!.id);

    await db.insert(sellers).values({
      userId: sellerUser!.id,
      storeName: "OAuth Store",
      warehousePincode: "560001",
    });

    const { session } = await authService.verifyOtp(
      { email, otp: await issueDeterministicOtp(email) },
      { ipAddress: "127.0.0.1", userAgent: "Vitest", deviceId: "dev-seller" }
    );

    const createClientRes = await app.inject({
      method: "POST",
      url: "/api/v1/seller/oauth-clients",
      headers: { authorization: `Bearer ${session.accessToken}` },
      payload: { name: "ERP Sync", scopes: ["orders:read"] },
    });
    expect(createClientRes.statusCode).toBe(201);
    const createdClient = createClientRes.json() as { clientId: string; clientSecret: string };

    const tokenRes = await app.inject({
      method: "POST",
      url: "/api/v1/oauth/token",
      payload: {
        grant_type: "client_credentials",
        client_id: createdClient.clientId,
        client_secret: createdClient.clientSecret,
      },
    });
    expect(tokenRes.statusCode).toBe(200);
    const tokenBody = tokenRes.json() as { access_token: string; scope: string };
    expect(tokenBody.scope).toBe("orders:read");

    const ordersRes = await app.inject({
      method: "GET",
      url: "/api/v1/seller/orders",
      headers: { authorization: `Bearer ${tokenBody.access_token}` },
    });
    expect(ordersRes.statusCode).toBe(200);

    // Missing catalog:write scope -> 403 Forbidden
    const createProdRes = await app.inject({
      method: "POST",
      url: "/api/v1/seller/products",
      headers: { authorization: `Bearer ${tokenBody.access_token}` },
      payload: {},
    });
    expect(createProdRes.statusCode).toBe(403);
  });

  it("supports email+password registration, login, Altcha PoW after failed logins, and password update", async () => {
    const email = `auth.pwd.${crypto.randomUUID().slice(0, 8)}@kart.local`;
    cleanupEmails.push(email);
    await valkey.del(`pwd_fail:${email}`);

    const regRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/register",
      payload: {
        name: "Password Shopper",
        email,
        password: "StrongPassword#1",
      },
    });
    expect(regRes.statusCode).toBe(201);
    const regBody = regRes.json() as {
      accessToken: string;
      user: { id: string; hasPassword: boolean };
    };
    cleanupUserIds.push(regBody.user.id);
    expect(regBody.user.hasPassword).toBe(true);

    // 3 wrong password attempts -> triggers STEP_UP_REQUIRED on 4th attempt
    for (let i = 0; i < 3; i++) {
      const bad = await app.inject({
        method: "POST",
        url: "/api/v1/auth/password/login",
        payload: { email, password: "WrongPassword#0" },
      });
      expect(bad.statusCode).toBe(401);
    }

    const stepUpRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/login",
      payload: { email, password: "StrongPassword#1" },
    });
    expect(stepUpRes.statusCode).toBe(429);
    const challenge = (stepUpRes.json() as { error: { details: { challenge: Challenge } } }).error
      .details.challenge;
    const solution = await solveChallenge({ challenge, deriveKey });
    const altchaPayload = Buffer.from(JSON.stringify({ challenge, solution })).toString("base64");

    const okLogin = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/login",
      payload: { email, password: "StrongPassword#1", altchaPayload },
    });
    expect(okLogin.statusCode).toBe(200);

    // Update password in /auth/password/set and verify new password logs in
    const updRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/set",
      headers: { authorization: `Bearer ${regBody.accessToken}` },
      payload: {
        currentPassword: "StrongPassword#1",
        newPassword: "UpdatedPassword#2",
      },
    });
    expect(updRes.statusCode).toBe(200);

    const newLoginRes = await app.inject({
      method: "POST",
      url: "/api/v1/auth/password/login",
      payload: { email, password: "UpdatedPassword#2" },
    });
    expect(newLoginRes.statusCode).toBe(200);
  });
});

async function issueDeterministicOtp(email: string): Promise<string> {
  const { env } = await import("../../config/env.js");
  const otp = "123456";
  const hash = crypto
    .createHmac("sha256", env.JWT_ACCESS_SECRET)
    .update(`${email}:${otp}`)
    .digest("hex");
  if (valkey.status === "wait") await valkey.connect();
  await valkey.set(`otp:${email}`, hash, "EX", 300);
  await valkey.del(`otp_attempts:${email}`);
  return otp;
}
