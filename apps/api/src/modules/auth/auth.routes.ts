import { SendOtpRequestSchema, VerifyOtpRequestSchema } from "@kart/shared";
import rateLimit from "@fastify/rate-limit";
import type { FastifyInstance } from "fastify";
import { requireRole, verifyJwt } from "../../common/middleware/authGuard.js";
import { env } from "../../config/env.js";
import { valkey } from "../../lib/clients.js";
import { authService } from "./auth.service.js";

const REFRESH_COOKIE_NAME = "kart_refresh_token";
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60;

export async function authRoutes(app: FastifyInstance) {
  await app.register(async function otpScopedRoutes(scoped) {
    await scoped.register(rateLimit, {
      max: 5,
      timeWindow: "10 minutes",
      redis: valkey,
      keyGenerator: (req) => {
        const body = req.body as { email?: string } | undefined;
        const email = typeof body?.email === "string" ? body.email.toLowerCase() : "unknown";
        return `otp-rl:${req.ip}:${email}`;
      },
    });

    scoped.post("/api/v1/auth/otp/send", async (req, reply) => {
      const parsed = SendOtpRequestSchema.parse(req.body);
      const result = await authService.sendOtp(parsed);
      return reply.code(200).send(result);
    });
  });

  app.post("/api/v1/auth/otp/verify", async (req, reply) => {
    const parsed = VerifyOtpRequestSchema.parse(req.body);
    const { session, refreshToken } = await authService.verifyOtp(parsed);

    reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      path: "/",
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });

    return reply.code(200).send(session);
  });

  app.post("/api/v1/auth/refresh", async (req, reply) => {
    const rawRefresh = req.cookies[REFRESH_COOKIE_NAME];
    const { session, refreshToken } = await authService.refreshSession(rawRefresh);

    reply.setCookie(REFRESH_COOKIE_NAME, refreshToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
      path: "/",
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });

    return reply.code(200).send(session);
  });

  app.post("/api/v1/auth/logout", async (req, reply) => {
    const rawRefresh = req.cookies[REFRESH_COOKIE_NAME];
    await authService.logout(rawRefresh);
    reply.clearCookie(REFRESH_COOKIE_NAME, { path: "/" });
    return reply.code(200).send({ message: "Logged out" });
  });

  app.get("/api/v1/auth/me", { preHandler: verifyJwt }, async (req) => {
    const user = await authService.getMe(req.authUser!.id);
    return { user };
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
