import { createChallenge, verifySolution, type Challenge, type Solution } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/sha";
import { env } from "../../config/env.js";
import { valkey } from "../../lib/clients.js";

/**
 * Atomic Redis/Valkey Lua token bucket limiter.
 * Prevents race conditions across horizontally scaled API replicas.
 */
const TOKEN_BUCKET_LUA = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refill_per_ms = tonumber(ARGV[2])
local now_ms = tonumber(ARGV[3])
local requested = tonumber(ARGV[4])
local ttl_sec = tonumber(ARGV[5])

local data = redis.call("HMGET", key, "tokens", "ts")
local tokens = tonumber(data[1])
local last_ts = tonumber(data[2])

if tokens == nil or last_ts == nil then
  tokens = capacity
  last_ts = now_ms
else
  local elapsed = math.max(0, now_ms - last_ts)
  tokens = math.min(capacity, tokens + (elapsed * refill_per_ms))
  last_ts = now_ms
end

local allowed = 0
local retry_after_sec = 0
if tokens >= requested then
  tokens = tokens - requested
  allowed = 1
else
  local deficit = requested - tokens
  retry_after_sec = math.ceil((deficit / refill_per_ms) / 1000)
end

redis.call("HSET", key, "tokens", tostring(tokens), "ts", tostring(last_ts))
redis.call("EXPIRE", key, ttl_sec)

return { allowed, math.floor(tokens), retry_after_sec }
`;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export async function consumeTokenBucket(params: {
  key: string;
  capacity: number;
  windowSeconds: number;
  requested?: number;
}): Promise<RateLimitResult> {
  if (valkey.status === "wait") await valkey.connect();

  const capacity = params.capacity;
  const refillPerMs = capacity / (params.windowSeconds * 1000);
  const nowMs = Date.now();
  const requested = params.requested ?? 1;
  const ttlSec = Math.max(60, params.windowSeconds * 2);

  const raw = (await valkey.eval(
    TOKEN_BUCKET_LUA,
    1,
    params.key,
    String(capacity),
    String(refillPerMs),
    String(nowMs),
    String(requested),
    String(ttlSec)
  )) as [number, number, number];

  return {
    allowed: Number(raw[0]) === 1,
    remaining: Math.max(0, Number(raw[1])),
    retryAfterSeconds: Math.max(0, Number(raw[2])),
  };
}

export async function createStepUpChallenge(): Promise<Challenge> {
  return createChallenge({
    algorithm: "SHA-256",
    cost: 1,
    keyPrefix: "00",
    deriveKey,
    hmacSignatureSecret: env.JWT_ACCESS_SECRET,
    expiresAt: new Date(Date.now() + 120_000),
  });
}

export async function verifyStepUpPayload(payloadBase64: string): Promise<boolean> {
  try {
    const decoded = JSON.parse(Buffer.from(payloadBase64, "base64").toString("utf8")) as {
      challenge?: Challenge;
      solution?: Solution;
    };

    if (!decoded?.challenge?.parameters?.nonce || !decoded?.solution) {
      return false;
    }

    const nonce = decoded.challenge.parameters.nonce;
    if (valkey.status === "wait") await valkey.connect();

    // Prevent proof-of-work replay
    const firstUse = await valkey.set(`altcha:used:${nonce}`, "1", "EX", 180, "NX");
    if (firstUse !== "OK") {
      return false;
    }

    const res = await verifySolution({
      challenge: decoded.challenge,
      solution: decoded.solution,
      deriveKey,
      hmacSignatureSecret: env.JWT_ACCESS_SECRET,
    });
    return res.verified;
  } catch {
    return false;
  }
}
