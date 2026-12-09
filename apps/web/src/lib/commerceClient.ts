import type {
  AddressDto,
  AuthUser,
  CouponDto,
  ProductCardSummary,
  ProductQuestion,
  UpdateProfileRequest,
  ValidateCouponResponse,
  WishlistItemDto,
} from "@kart/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";
const RECENTLY_VIEWED_KEY = "kart_recently_viewed";
const RECENT_SEARCHES_KEY = "kart_recent_searches";
const COMPARE_KEY = "kart_compare_items";
const SELECTED_COUPON_KEY = "kart_selected_coupon";

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
  }
  return body;
}

export async function fetchWishlistApi(
  accessToken: string
): Promise<{ items: WishlistItemDto[]; variantIds: string[] }> {
  const res = await fetch(`${API_URL}/api/v1/wishlist`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJsonOrThrow(res);
}

export async function toggleWishlistApi(
  accessToken: string,
  variantId: string
): Promise<{ wishlisted: boolean; variantIds: string[] }> {
  const res = await fetch(`${API_URL}/api/v1/wishlist/toggle`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ variantId }),
  });
  return parseJsonOrThrow(res);
}

export async function fetchCouponsApi(): Promise<CouponDto[]> {
  const res = await fetch(`${API_URL}/api/v1/coupons`);
  const data = await parseJsonOrThrow<{ coupons: CouponDto[] }>(res);
  return data.coupons;
}

export async function validateCouponApi(
  code: string,
  subtotalPaise: number
): Promise<ValidateCouponResponse> {
  const res = await fetch(`${API_URL}/api/v1/coupons/validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, subtotalPaise }),
  });
  return parseJsonOrThrow(res);
}

export async function updateProfileApi(
  accessToken: string,
  input: UpdateProfileRequest
): Promise<AuthUser> {
  const res = await fetch(`${API_URL}/api/v1/auth/me`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });
  const data = await parseJsonOrThrow<{ user: AuthUser }>(res);
  return data.user;
}

export async function setDefaultAddressApi(
  accessToken: string,
  addressId: string
): Promise<AddressDto> {
  const res = await fetch(`${API_URL}/api/v1/addresses/${addressId}/default`, {
    method: "PATCH",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseJsonOrThrow<{ address: AddressDto }>(res);
  return data.address;
}

export async function deleteAddressApi(accessToken: string, addressId: string): Promise<void> {
  const res = await fetch(`${API_URL}/api/v1/addresses/${addressId}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  await parseJsonOrThrow(res);
}

export async function markReviewHelpfulApi(
  accessToken: string,
  reviewId: string
): Promise<{ reviewId: string; helpfulCount: number }> {
  const res = await fetch(`${API_URL}/api/v1/reviews/${reviewId}/helpful`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseJsonOrThrow(res);
}

export async function askQuestionApi(
  accessToken: string,
  productId: string,
  question: string
): Promise<ProductQuestion> {
  const res = await fetch(`${API_URL}/api/v1/products/${productId}/questions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ question }),
  });
  const data = await parseJsonOrThrow<{ question: ProductQuestion }>(res);
  return data.question;
}

export async function answerQuestionApi(
  accessToken: string,
  questionId: string,
  answer: string
): Promise<ProductQuestion> {
  const res = await fetch(`${API_URL}/api/v1/questions/${questionId}/answer`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ answer }),
  });
  const data = await parseJsonOrThrow<{ question: ProductQuestion }>(res);
  return data.question;
}

export interface CompareVariantItem {
  variantId: string;
  productId: string;
  sku: string;
  title: string;
  slug: string;
  brand: string;
  categoryName: string;
  categorySlug: string;
  specs: Record<string, Record<string, string>>;
  highlights: string[];
  attributes: Record<string, string>;
  mrpPaise: number;
  sellingPricePaise: number;
  discountPercent: number;
  imageUrl: string;
  ratingAvg: string;
  ratingCount: number;
  isAssured: boolean;
  inStock: boolean;
  sellerStoreName: string;
}

export async function fetchCompareVariantsApi(variantIds: string[]): Promise<CompareVariantItem[]> {
  if (variantIds.length === 0) return [];
  const res = await fetch(
    `${API_URL}/api/v1/compare?ids=${encodeURIComponent(variantIds.join(","))}`
  );
  const data = await parseJsonOrThrow<{ items: CompareVariantItem[] }>(res);
  return data.items;
}

export async function requestOrderReturnApi(accessToken: string, orderId: string, reason: string) {
  const res = await fetch(`${API_URL}/api/v1/orders/${orderId}/return`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ reason }),
  });
  return parseJsonOrThrow(res);
}

export async function processSellerReturnApi(
  accessToken: string,
  orderItemId: string,
  action: "APPROVE" | "REJECT"
) {
  const res = await fetch(`${API_URL}/api/v1/seller/orders/${orderItemId}/refund`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ action }),
  });
  return parseJsonOrThrow(res);
}

// Local browser helpers (Recently Viewed, Recent Searches, Compare List, Coupon Draft)
export function getRecentlyViewed(): ProductCardSummary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENTLY_VIEWED_KEY);
    return raw ? (JSON.parse(raw) as ProductCardSummary[]) : [];
  } catch {
    return [];
  }
}

export function recordRecentlyViewed(item: ProductCardSummary): void {
  if (typeof window === "undefined") return;
  try {
    const current = getRecentlyViewed().filter((x) => x.variantId !== item.variantId);
    window.localStorage.setItem(
      RECENTLY_VIEWED_KEY,
      JSON.stringify([item, ...current].slice(0, 8))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getRecentSearches(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export function addRecentSearch(q: string): void {
  if (typeof window === "undefined") return;
  const trimmed = q.trim();
  if (!trimmed) return;
  try {
    const current = getRecentSearches().filter((s) => s.toLowerCase() !== trimmed.toLowerCase());
    window.localStorage.setItem(
      RECENT_SEARCHES_KEY,
      JSON.stringify([trimmed, ...current].slice(0, 6))
    );
  } catch {
    // Ignore
  }
}

export interface CompareLocalItem {
  variantId: string;
  title: string;
  imageUrl: string;
}

export function getCompareItems(): CompareLocalItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(COMPARE_KEY);
    return raw ? (JSON.parse(raw) as CompareLocalItem[]) : [];
  } catch {
    return [];
  }
}

export function toggleCompareItem(item: CompareLocalItem): CompareLocalItem[] {
  if (typeof window === "undefined") return [];
  const current = getCompareItems();
  const exists = current.some((x) => x.variantId === item.variantId);
  const next = exists
    ? current.filter((x) => x.variantId !== item.variantId)
    : [...current.slice(-3), item];
  window.localStorage.setItem(COMPARE_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event("kart-compare-updated"));
  return next;
}

export function clearCompareItems(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(COMPARE_KEY);
  window.dispatchEvent(new Event("kart-compare-updated"));
}

export function setSelectedCouponDraft(code: string | null): void {
  if (typeof window === "undefined") return;
  if (code) window.sessionStorage.setItem(SELECTED_COUPON_KEY, code);
  else window.sessionStorage.removeItem(SELECTED_COUPON_KEY);
}

export function getSelectedCouponDraft(): string {
  if (typeof window === "undefined") return "";
  return window.sessionStorage.getItem(SELECTED_COUPON_KEY) ?? "";
}
