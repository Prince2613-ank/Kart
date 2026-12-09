import type {
  ActiveSessionDto,
  AuthSessionResponse,
  CreateOAuthClientResponse,
  OAuthClientDto,
  OAuthScope,
  PasskeyDto,
} from "@kart/shared";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

export interface AltchaChallengePayload {
  parameters: {
    algorithm: string;
    nonce: string;
    salt: string;
    cost: number;
    keyLength: number;
    keyPrefix: string;
    expiresAt?: number;
  };
  signature?: string;
}

export class StepUpChallengeError extends Error {
  public readonly challenge: AltchaChallengePayload;

  constructor(message: string, challenge: AltchaChallengePayload) {
    super(message);
    this.name = "StepUpChallengeError";
    this.challenge = challenge;
  }
}

export function getDeviceId(): string {
  if (typeof window === "undefined") return "ssr-device";
  const existing = window.localStorage.getItem("kart_device_id");
  if (existing) return existing;
  const generated =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `web-${crypto.randomUUID()}`
      : `web-${Date.now()}`;
  window.localStorage.setItem("kart_device_id", generated);
  return generated;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & {
    error?: { code?: string; message?: string; details?: { challenge?: AltchaChallengePayload } };
  };
  if (!res.ok) {
    if (
      res.status === 429 &&
      data?.error?.code === "STEP_UP_REQUIRED" &&
      data.error.details?.challenge
    ) {
      throw new StepUpChallengeError(
        data.error.message ?? "Complete security challenge",
        data.error.details.challenge
      );
    }
    throw new Error(data?.error?.message ?? `Request failed (${res.status})`);
  }
  return data;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function solveAltchaPowBase64(challenge: AltchaChallengePayload): Promise<string> {
  const saltBytes = hexToBytes(challenge.parameters.salt);
  const nonceBytes = hexToBytes(challenge.parameters.nonce);
  const cost = Math.max(1, challenge.parameters.cost || 1);
  const keyLength = challenge.parameters.keyLength || 32;
  const prefix = (challenge.parameters.keyPrefix || "00").toLowerCase();

  const buf = new Uint8Array(saltBytes.length + nonceBytes.length + 4);
  buf.set(saltBytes, 0);
  buf.set(nonceBytes, saltBytes.length);
  const view = new DataView(buf.buffer);

  for (let counter = 0; counter <= 1_000_000; counter++) {
    view.setUint32(saltBytes.length + nonceBytes.length, counter, false);
    let current = new Uint8Array(buf);
    for (let i = 0; i < cost; i++) {
      const digest = await crypto.subtle.digest("SHA-256", current);
      current = new Uint8Array(digest);
    }
    const derived = current.subarray(0, keyLength);
    const hex = bytesToHex(derived);
    if (hex.startsWith(prefix)) {
      const json = JSON.stringify({
        challenge,
        solution: { counter, derivedKey: hex },
      });
      return btoa(json);
    }
  }
  throw new Error("Proof-of-work timeout exceeded");
}

export async function sendOtp(
  email: string,
  altchaPayload?: string
): Promise<{ message: string; expiresInSeconds: number }> {
  const res = await fetch(`${API_URL}/api/v1/auth/otp/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, deviceId: getDeviceId(), altchaPayload }),
  });
  return parseJsonOrThrow(res);
}

export async function verifyOtp(
  email: string,
  otp: string,
  name?: string
): Promise<AuthSessionResponse> {
  const res = await fetch(`${API_URL}/api/v1/auth/otp/verify`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      otp,
      name: name?.trim() ? name.trim() : undefined,
      deviceId: getDeviceId(),
    }),
  });
  return parseJsonOrThrow(res);
}

export async function refreshSession(): Promise<AuthSessionResponse | null> {
  const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: { "x-device-id": getDeviceId() },
  });
  if (!res.ok) return null;
  return (await res.json()) as AuthSessionResponse;
}

export async function logoutSession(accessToken?: string): Promise<void> {
  await fetch(`${API_URL}/api/v1/auth/logout`, {
    method: "POST",
    credentials: "include",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
}

export async function fetchSessions(accessToken: string): Promise<ActiveSessionDto[]> {
  const res = await fetch(`${API_URL}/api/v1/auth/sessions`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseJsonOrThrow<{ sessions: ActiveSessionDto[] }>(res);
  return data.sessions;
}

export async function revokeSessionApi(accessToken: string, sessionId: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/v1/auth/sessions/${sessionId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await parseJsonOrThrow(res);
}

export async function revokeAllSessionsApi(accessToken: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/v1/auth/sessions`, {
    method: "DELETE",
    credentials: "include",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await parseJsonOrThrow(res);
}

export async function fetchPasskeys(accessToken: string): Promise<PasskeyDto[]> {
  const res = await fetch(`${API_URL}/api/v1/auth/passkeys`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseJsonOrThrow<{ passkeys: PasskeyDto[] }>(res);
  return data.passkeys;
}

export async function registerPasskey(
  accessToken: string,
  friendlyName?: string
): Promise<PasskeyDto> {
  const optRes = await fetch(`${API_URL}/api/v1/auth/passkeys/register/options`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const optionsJSON =
    await parseJsonOrThrow<Parameters<typeof startRegistration>[0]["optionsJSON"]>(optRes);
  const attResp = await startRegistration({ optionsJSON });

  const verifyRes = await fetch(`${API_URL}/api/v1/auth/passkeys/register/verify`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ friendlyName, response: attResp }),
  });
  const body = await parseJsonOrThrow<{ passkey: PasskeyDto }>(verifyRes);
  return body.passkey;
}

export async function deletePasskeyApi(accessToken: string, passkeyId: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/v1/auth/passkeys/${passkeyId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await parseJsonOrThrow(res);
}

export async function loginWithPasskey(email?: string): Promise<AuthSessionResponse> {
  const optRes = await fetch(`${API_URL}/api/v1/auth/passkeys/login/options`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email?.trim() ? email.trim() : undefined }),
  });
  const { challengeId, options } = await parseJsonOrThrow<{
    challengeId: string;
    options: Parameters<typeof startAuthentication>[0]["optionsJSON"];
  }>(optRes);

  const authResp = await startAuthentication({ optionsJSON: options });

  const verifyRes = await fetch(`${API_URL}/api/v1/auth/passkeys/login/verify`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ challengeId, response: authResp, deviceId: getDeviceId() }),
  });
  return parseJsonOrThrow(verifyRes);
}

export async function fetchOAuthClients(accessToken: string): Promise<OAuthClientDto[]> {
  const res = await fetch(`${API_URL}/api/v1/seller/oauth-clients`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseJsonOrThrow<{ clients: OAuthClientDto[] }>(res);
  return data.clients;
}

export async function createOAuthClientApi(
  accessToken: string,
  name: string,
  scopes: OAuthScope[]
): Promise<CreateOAuthClientResponse> {
  const res = await fetch(`${API_URL}/api/v1/seller/oauth-clients`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ name, scopes }),
  });
  return parseJsonOrThrow(res);
}

export async function revokeOAuthClientApi(
  accessToken: string,
  clientRowId: string
): Promise<void> {
  const res = await fetch(`${API_URL}/api/v1/seller/oauth-clients/${clientRowId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await parseJsonOrThrow(res);
}

export async function testSellerRbac(
  accessToken: string
): Promise<{ status: number; message: string }> {
  const res = await fetch(`${API_URL}/api/v1/auth/seller-check`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = (await res.json()) as { message?: string; error?: { message?: string } };
  return {
    status: res.status,
    message: body.message ?? body.error?.message ?? "Unknown response",
  };
}
