import type { AuthSessionResponse } from "@kart/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(data?.error?.message ?? `Request failed (${res.status})`);
  }
  return data;
}

export async function sendOtp(
  email: string
): Promise<{ message: string; expiresInSeconds: number }> {
  const res = await fetch(`${API_URL}/api/v1/auth/otp/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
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
    body: JSON.stringify({ email, otp, name: name?.trim() ? name.trim() : undefined }),
  });
  return parseJsonOrThrow(res);
}

export async function refreshSession(): Promise<AuthSessionResponse | null> {
  const res = await fetch(`${API_URL}/api/v1/auth/refresh`, {
    method: "POST",
    credentials: "include",
  });
  if (!res.ok) return null;
  return (await res.json()) as AuthSessionResponse;
}

export async function logoutSession(): Promise<void> {
  await fetch(`${API_URL}/api/v1/auth/logout`, {
    method: "POST",
    credentials: "include",
  });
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
