import crypto from "node:crypto";
import type {
  ActiveSessionDto,
  AuthSessionResponse,
  AuthUser,
  PasswordLoginRequest,
  PasswordRegisterRequest,
  SendOtpRequest,
  SetPasswordRequest,
  VerifyOtpRequest,
} from "@kart/shared";
import { jwtVerify, SignJWT } from "jose";
import { AppError } from "../../common/errors/AppError.js";
import { env } from "../../config/env.js";
import { valkey } from "../../lib/clients.js";
import { kartQueue } from "../../lib/queue.js";
import { authRepository } from "./auth.repository.js";
import { signAccessJwt } from "./jwks.js";
import { hashSecretValue, verifySecretValue } from "./password.js";
import { consumeTokenBucket, createStepUpChallenge, verifyStepUpPayload } from "./rateLimiter.js";
import { recordDeviceLoginGraph } from "../../db/neo4j.js";

const OTP_TTL_SECONDS = 300; // 5 minutes
const MAX_OTP_ATTEMPTS = 5;
const ACCESS_TTL_SECONDS = 15 * 60; // 15 minutes
const REFRESH_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days

const refreshSecretKey = new TextEncoder().encode(env.JWT_REFRESH_SECRET);

export interface RequestDeviceMeta {
  ipAddress: string | null;
  userAgent: string | null;
  deviceId?: string;
}

function hashOtp(email: string, otp: string): string {
  return crypto.createHmac("sha256", env.JWT_ACCESS_SECRET).update(`${email}:${otp}`).digest("hex");
}

function parseDeviceLabel(userAgent: string | null): string {
  if (!userAgent) return "API / Unknown Device";
  const browser = userAgent.includes("Edg")
    ? "Edge"
    : userAgent.includes("Chrome")
      ? "Chrome"
      : userAgent.includes("Firefox")
        ? "Firefox"
        : userAgent.includes("Safari")
          ? "Safari"
          : userAgent.includes("Playwright")
            ? "Playwright Chromium"
            : "Browser";

  const os = userAgent.includes("Windows")
    ? "Windows"
    : userAgent.includes("Mac OS")
      ? "macOS"
      : userAgent.includes("Android")
        ? "Android"
        : userAgent.includes("iPhone")
          ? "iOS"
          : userAgent.includes("Linux")
            ? "Linux"
            : "Unknown OS";

  return `${browser} on ${os}`;
}

export function toAuthUser(row: {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  passwordHash?: string | null;
  role: "CUSTOMER" | "SELLER" | "ADMIN";
}): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    phone: row.phone,
    role: row.role,
    hasPassword: Boolean(row.passwordHash),
  };
}

export async function issueSessionTokens(
  user: AuthUser,
  meta: RequestDeviceMeta,
  existingSessionId?: string
): Promise<{
  session: AuthSessionResponse;
  refreshToken: string;
}> {
  const accessJti = crypto.randomUUID();
  const refreshJti = crypto.randomUUID();
  const sessionId = existingSessionId ?? crypto.randomUUID();

  const accessToken = await signAccessJwt(
    {
      email: user.email,
      role: user.role,
      sid: sessionId,
    },
    user.id,
    accessJti,
    "15m"
  );

  const refreshToken = await new SignJWT({
    jti: refreshJti,
    sid: sessionId,
    type: "refresh",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(refreshSecretKey);

  if (existingSessionId) {
    await authRepository.rotateSessionTokens(existingSessionId, refreshJti, accessJti);
  } else {
    const deviceId = meta.deviceId?.trim() || `dev-${crypto.randomBytes(6).toString("hex")}`;
    await authRepository.createSession({
      id: sessionId,
      userId: user.id,
      deviceId,
      deviceLabel: parseDeviceLabel(meta.userAgent),
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      refreshJti,
      accessJti,
    });
  }

  if (valkey.status === "wait") await valkey.connect();
  await valkey.set(`refresh:${user.id}:${refreshJti}`, sessionId, "EX", REFRESH_TTL_SECONDS);

  if (meta.deviceId) {
    void recordDeviceLoginGraph(user.id, meta.deviceId, meta.ipAddress);
  }

  return {
    session: { accessToken, user },
    refreshToken,
  };
}

export const authService = {
  async createAltchaChallenge() {
    return createStepUpChallenge();
  },

  async registerWithPassword(input: PasswordRegisterRequest, meta: RequestDeviceMeta) {
    const email = input.email.trim().toLowerCase();
    const existing = await authRepository.findUserByEmail(email);

    if (existing?.passwordHash) {
      throw AppError.conflict("An account with this email already exists. Please sign in.");
    }

    const passwordHash = hashSecretValue(input.password);
    const userRow = existing
      ? await authRepository.updateUserPasswordHash(existing.id, passwordHash, input.name.trim())
      : await authRepository.createUserWithPassword(email, input.name.trim(), passwordHash);

    if (!userRow) {
      throw AppError.badRequest("Could not create account");
    }

    return issueSessionTokens(toAuthUser(userRow), meta);
  },

  async loginWithPassword(input: PasswordLoginRequest, meta: RequestDeviceMeta) {
    const email = input.email.trim().toLowerCase();
    const ip = meta.ipAddress ?? "unknown";

    const ipLimit = await consumeTokenBucket({
      key: `rl:pwd:ip:${ip}`,
      capacity: 30,
      windowSeconds: 600,
    });
    if (!ipLimit.allowed) {
      throw new AppError(
        `Too many login attempts from this IP. Retry in ${ipLimit.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    if (valkey.status === "wait") await valkey.connect();
    const failCount = Number((await valkey.get(`pwd_fail:${email}`)) ?? "0");
    if (failCount >= 3 || input.altchaPayload) {
      if (!input.altchaPayload) {
        const challenge = await createStepUpChallenge();
        throw new AppError(
          "Multiple failed login attempts detected. Complete security check to continue.",
          429,
          "STEP_UP_REQUIRED",
          { challenge }
        );
      }
      const validPow = await verifyStepUpPayload(input.altchaPayload);
      if (!validPow) {
        throw AppError.badRequest("Invalid or expired security challenge solution");
      }
    }

    const userRow = await authRepository.findUserByEmail(email);
    const passwordValid = verifySecretValue(input.password, userRow?.passwordHash);

    if (!userRow || !passwordValid) {
      const nextFail = await valkey.incr(`pwd_fail:${email}`);
      if (nextFail === 1) {
        await valkey.expire(`pwd_fail:${email}`, 600);
      }
      if (!userRow?.passwordHash && userRow) {
        throw AppError.unauthorized(
          "This account currently uses Email OTP only. Login via Email OTP and set a password in My Account."
        );
      }
      throw AppError.unauthorized("Invalid email or password");
    }

    await valkey.del(`pwd_fail:${email}`);
    return issueSessionTokens(toAuthUser(userRow), meta);
  },

  async setPassword(userId: string, input: SetPasswordRequest): Promise<AuthUser> {
    const userRow = await authRepository.findUserById(userId);
    if (!userRow) {
      throw AppError.notFound("User not found");
    }

    if (userRow.passwordHash) {
      if (
        !input.currentPassword ||
        !verifySecretValue(input.currentPassword, userRow.passwordHash)
      ) {
        throw AppError.unauthorized("Current password is incorrect");
      }
    }

    const newHash = hashSecretValue(input.newPassword);
    const updated = await authRepository.updateUserPasswordHash(userId, newHash);
    if (!updated) {
      throw AppError.notFound("User not found");
    }

    return toAuthUser(updated);
  },

  async sendOtp(
    input: SendOtpRequest,
    meta: RequestDeviceMeta
  ): Promise<{ message: string; expiresInSeconds: number; remainingTokens?: number }> {
    const email = input.email.trim().toLowerCase();
    const ip = meta.ipAddress ?? "unknown";

    // Edge/Service Atomic Lua Token Bucket: max 15 requests / 10m per IP, max 6 / 10m per email
    const ipLimit = await consumeTokenBucket({
      key: `rl:otp:ip:${ip}`,
      capacity: 15,
      windowSeconds: 600,
    });
    if (!ipLimit.allowed) {
      throw new AppError(
        `Too many OTP requests from this IP. Retry in ${ipLimit.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    const emailLimit = await consumeTokenBucket({
      key: `rl:otp:email:${email}`,
      capacity: 6,
      windowSeconds: 600,
    });
    if (!emailLimit.allowed) {
      throw new AppError(
        `OTP rate limit exceeded for ${email}. Retry in ${emailLimit.retryAfterSeconds}s.`,
        429,
        "RATE_LIMITED"
      );
    }

    // Risk-based step-up: after 3 rapid OTP sends in 10 minutes, require Altcha Proof-of-Work
    if (valkey.status === "wait") await valkey.connect();
    const riskCount = await valkey.incr(`otp_risk:${email}`);
    if (riskCount === 1) {
      await valkey.expire(`otp_risk:${email}`, 600);
    }

    if (riskCount > 3 || input.altchaPayload) {
      if (!input.altchaPayload) {
        const challenge = await createStepUpChallenge();
        throw new AppError(
          "Unusual OTP velocity detected. Complete proof-of-work verification.",
          429,
          "STEP_UP_REQUIRED",
          { challenge }
        );
      }
      const validPow = await verifyStepUpPayload(input.altchaPayload);
      if (!validPow) {
        throw AppError.badRequest("Invalid or expired security challenge solution");
      }
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    const hashed = hashOtp(email, otp);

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
      remainingTokens: emailLimit.remaining,
    };
  },

  async verifyOtp(input: VerifyOtpRequest, meta: RequestDeviceMeta) {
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

    await valkey.del(`otp:${email}`, `otp_attempts:${email}`, `otp_risk:${email}`);

    const userRow = await authRepository.upsertUserByEmail(email, input.name);
    return issueSessionTokens(toAuthUser(userRow), meta);
  },

  async refreshSession(rawRefreshToken: string | undefined, meta: RequestDeviceMeta) {
    if (!rawRefreshToken) {
      throw AppError.unauthorized("Missing refresh token cookie");
    }

    let userId: string;
    let jti: string;
    let sid: string | undefined;

    try {
      const { payload } = await jwtVerify(rawRefreshToken, refreshSecretKey);
      if (typeof payload.sub !== "string" || typeof payload.jti !== "string") {
        throw AppError.unauthorized("Invalid refresh token payload");
      }
      userId = payload.sub;
      jti = payload.jti;
      sid = typeof payload.sid === "string" ? payload.sid : undefined;
    } catch {
      throw AppError.unauthorized("Refresh token is invalid or expired");
    }

    if (valkey.status === "wait") await valkey.connect();
    const key = `refresh:${userId}:${jti}`;
    const exists = await valkey.get(key);

    if (!exists) {
      // Potential token reuse attack: revoke ALL active sessions and blacklist access JTIs
      const revokedSessions = await authRepository.revokeAllUserSessions(userId);
      const allSessionKeys = await valkey.keys(`refresh:${userId}:*`);
      if (allSessionKeys.length > 0) {
        await valkey.del(...allSessionKeys);
      }
      await Promise.all(
        revokedSessions.map((s) => valkey.set(`revoked_jti:${s.accessJti}`, "1", "EX", 900))
      );
      throw AppError.unauthorized("Refresh token revoked or already used");
    }

    await valkey.del(key);

    const dbSession = await authRepository.findSessionByRefreshJti(jti);
    const userRow = await authRepository.findUserById(userId);
    if (!userRow) {
      throw AppError.unauthorized("User account no longer exists");
    }

    return issueSessionTokens(toAuthUser(userRow), meta, dbSession?.id ?? sid);
  },

  async logout(rawRefreshToken: string | undefined, accessJti?: string): Promise<void> {
    if (valkey.status === "wait") await valkey.connect();

    if (accessJti) {
      await valkey.set(`revoked_jti:${accessJti}`, "1", "EX", ACCESS_TTL_SECONDS);
    }

    if (!rawRefreshToken) return;

    try {
      const { payload } = await jwtVerify(rawRefreshToken, refreshSecretKey);
      if (typeof payload.sub === "string" && typeof payload.jti === "string") {
        await valkey.del(`refresh:${payload.sub}:${payload.jti}`);
        const revoked = await authRepository.revokeSessionByRefreshJti(payload.jti);
        if (revoked?.accessJti) {
          await valkey.set(`revoked_jti:${revoked.accessJti}`, "1", "EX", ACCESS_TTL_SECONDS);
        }
      }
    } catch {
      // Ignore expired/invalid refresh tokens during logout
    }
  },

  async listSessions(userId: string, currentSessionId?: string): Promise<ActiveSessionDto[]> {
    const rows = await authRepository.listActiveSessions(userId);
    return rows.map((row) => ({
      id: row.id,
      deviceId: row.deviceId,
      deviceLabel: row.deviceLabel,
      ipAddress: row.ipAddress,
      lastSeenAt: row.lastSeenAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      isCurrent: row.id === currentSessionId,
    }));
  },

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const revoked = await authRepository.revokeSession(userId, sessionId);
    if (!revoked) {
      throw AppError.notFound("Active session not found");
    }

    if (valkey.status === "wait") await valkey.connect();
    await valkey.del(`refresh:${userId}:${revoked.refreshJti}`);
    await valkey.set(`revoked_jti:${revoked.accessJti}`, "1", "EX", ACCESS_TTL_SECONDS);
  },

  async revokeAllSessions(userId: string): Promise<{ revokedCount: number }> {
    const revoked = await authRepository.revokeAllUserSessions(userId);
    if (valkey.status === "wait") await valkey.connect();

    const keys = await valkey.keys(`refresh:${userId}:*`);
    if (keys.length > 0) {
      await valkey.del(...keys);
    }
    await Promise.all(
      revoked.map((s) => valkey.set(`revoked_jti:${s.accessJti}`, "1", "EX", ACCESS_TTL_SECONDS))
    );

    return { revokedCount: revoked.length };
  },

  async getMe(userId: string): Promise<AuthUser> {
    const userRow = await authRepository.findUserById(userId);
    if (!userRow) {
      throw AppError.notFound("User not found");
    }
    return toAuthUser(userRow);
  },
};
