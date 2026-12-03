import crypto from "node:crypto";
import type { AuthSessionResponse, AuthUser, SendOtpRequest, VerifyOtpRequest } from "@kart/shared";
import { jwtVerify, SignJWT } from "jose";
import { AppError } from "../../common/errors/AppError.js";
import { env } from "../../config/env.js";
import { valkey } from "../../lib/clients.js";
import { kartQueue } from "../../lib/queue.js";
import { authRepository } from "./auth.repository.js";

const OTP_TTL_SECONDS = 300; // 5 minutes
const MAX_OTP_ATTEMPTS = 5;
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

const accessSecretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const refreshSecretKey = new TextEncoder().encode(env.JWT_REFRESH_SECRET);

function hashOtp(email: string, otp: string): string {
  return crypto.createHmac("sha256", env.JWT_ACCESS_SECRET).update(`${email}:${otp}`).digest("hex");
}

function toAuthUser(row: {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  role: "CUSTOMER" | "SELLER" | "ADMIN";
}): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    role: row.role,
  };
}

async function issueSessionTokens(user: AuthUser): Promise<{
  session: AuthSessionResponse;
  refreshToken: string;
}> {
  const jti = crypto.randomUUID();

  const accessToken = await new SignJWT({
    email: user.email,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(accessSecretKey);

  const refreshToken = await new SignJWT({
    jti,
    type: "refresh",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(refreshSecretKey);

  if (valkey.status === "wait") await valkey.connect();
  await valkey.set(`refresh:${user.id}:${jti}`, "1", "EX", REFRESH_TTL_SECONDS);

  return {
    session: { accessToken, user },
    refreshToken,
  };
}

export const authService = {
  async sendOtp(input: SendOtpRequest): Promise<{ message: string; expiresInSeconds: number }> {
    const email = input.email.trim().toLowerCase();
    const otp = crypto.randomInt(100000, 1000000).toString();
    const hashed = hashOtp(email, otp);

    if (valkey.status === "wait") await valkey.connect();
    await valkey.set(`otp:${email}`, hashed, "EX", OTP_TTL_SECONDS);
    await valkey.del(`otp_attempts:${email}`);

    await kartQueue.add("send-otp-email", {
      type: "SEND_OTP_EMAIL",
      email,
      otp,
    });

    return {
      message: "OTP sent to your email address",
      expiresInSeconds: OTP_TTL_SECONDS,
    };
  },

  async verifyOtp(input: VerifyOtpRequest) {
    const email = input.email.trim().toLowerCase();
    if (valkey.status === "wait") await valkey.connect();

    const storedHash = await valkey.get(`otp:${email}`);
    if (!storedHash) {
      throw AppError.badRequest("OTP expired or not requested");
    }

    const attempts = await valkey.incr(`otp_attempts:${email}`);
    if (attempts === 1) {
      await valkey.expire(`otp_attempts:${email}`, OTP_TTL_SECONDS);
    }
    if (attempts > MAX_OTP_ATTEMPTS) {
      await valkey.del(`otp:${email}`);
      throw AppError.badRequest("Too many wrong OTP attempts. Please request a new OTP.");
    }

    const candidateHash = hashOtp(email, input.otp);
    const isMatch = crypto.timingSafeEqual(
      Buffer.from(storedHash, "hex"),
      Buffer.from(candidateHash, "hex")
    );

    if (!isMatch) {
      throw AppError.badRequest("Invalid OTP");
    }

    await valkey.del(`otp:${email}`, `otp_attempts:${email}`);

    const userRow = await authRepository.upsertUserByEmail(email, input.name);
    return issueSessionTokens(toAuthUser(userRow));
  },

  async refreshSession(rawRefreshToken: string | undefined) {
    if (!rawRefreshToken) {
      throw AppError.unauthorized("Missing refresh token cookie");
    }

    let userId: string;
    let jti: string;

    try {
      const { payload } = await jwtVerify(rawRefreshToken, refreshSecretKey);
      if (typeof payload.sub !== "string" || typeof payload.jti !== "string") {
        throw AppError.unauthorized("Invalid refresh token payload");
      }
      userId = payload.sub;
      jti = payload.jti;
    } catch {
      throw AppError.unauthorized("Refresh token is invalid or expired");
    }

    if (valkey.status === "wait") await valkey.connect();
    const key = `refresh:${userId}:${jti}`;
    const exists = await valkey.get(key);

    if (!exists) {
      // Potential token reuse attack: revoke all active sessions for this user
      const allSessionKeys = await valkey.keys(`refresh:${userId}:*`);
      if (allSessionKeys.length > 0) {
        await valkey.del(...allSessionKeys);
      }
      throw AppError.unauthorized("Refresh token revoked or already used");
    }

    await valkey.del(key);

    const userRow = await authRepository.findUserById(userId);
    if (!userRow) {
      throw AppError.unauthorized("User account no longer exists");
    }

    return issueSessionTokens(toAuthUser(userRow));
  },

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;

    try {
      const { payload } = await jwtVerify(rawRefreshToken, refreshSecretKey);
      if (typeof payload.sub === "string" && typeof payload.jti === "string") {
        if (valkey.status === "wait") await valkey.connect();
        await valkey.del(`refresh:${payload.sub}:${payload.jti}`);
      }
    } catch {
      // Ignore expired/invalid refresh tokens during logout
    }
  },

  async getMe(userId: string): Promise<AuthUser> {
    const userRow = await authRepository.findUserById(userId);
    if (!userRow) {
      throw AppError.notFound("User not found");
    }
    return toAuthUser(userRow);
  },
};
