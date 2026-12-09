import type { CartResponse, UpdateCartItemRequest } from "@kart/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";
const GUEST_CART_KEY = "kart_guest_cart";

export interface GuestCartItem {
  variantId: string;
  quantity: number;
}

export function getGuestCart(): GuestCartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as GuestCartItem[]) : [];
  } catch {
    return [];
  }
}

export function setGuestCart(items: GuestCartItem[]): number {
  if (typeof window === "undefined") return 0;
  window.localStorage.setItem(GUEST_CART_KEY, JSON.stringify(items));
  return items.reduce((sum, i) => sum + i.quantity, 0);
}

export function addToGuestCart(variantId: string, quantity = 1): number {
  const current = getGuestCart();
  const idx = current.findIndex((i) => i.variantId === variantId);
  if (idx >= 0) {
    current[idx]!.quantity = Math.min(10, current[idx]!.quantity + quantity);
  } else {
    current.push({ variantId, quantity: Math.min(10, quantity) });
  }
  return setGuestCart(current);
}

export function clearGuestCart(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(GUEST_CART_KEY);
}

async function parseOrThrow<T>(res: Response): Promise<T> {
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
  }
  return body;
}

export async function fetchCart(accessToken: string): Promise<CartResponse> {
  const res = await fetch(`${API_URL}/api/v1/cart`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseOrThrow<CartResponse>(res);
}

export async function previewGuestCart(items: GuestCartItem[]): Promise<CartResponse> {
  const res = await fetch(`${API_URL}/api/v1/cart/preview`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
  });
  return parseOrThrow<CartResponse>(res);
}

export async function addToCartApi(
  accessToken: string,
  variantId: string,
  quantity = 1
): Promise<CartResponse> {
  const res = await fetch(`${API_URL}/api/v1/cart`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ variantId, quantity }),
  });
  return parseOrThrow<CartResponse>(res);
}

export async function updateCartItemApi(
  accessToken: string,
  itemId: string,
  patch: UpdateCartItemRequest
): Promise<CartResponse> {
  const res = await fetch(`${API_URL}/api/v1/cart/${itemId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(patch),
  });
  return parseOrThrow<CartResponse>(res);
}

export async function removeCartItemApi(
  accessToken: string,
  itemId: string
): Promise<CartResponse> {
  const res = await fetch(`${API_URL}/api/v1/cart/${itemId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseOrThrow<CartResponse>(res);
}

export async function mergeGuestCartApi(
  accessToken: string,
  items: GuestCartItem[]
): Promise<CartResponse> {
  const res = await fetch(`${API_URL}/api/v1/cart/merge`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ items }),
  });
  return parseOrThrow<CartResponse>(res);
}
