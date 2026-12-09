import type {
  AdvanceSellerOrderStatusRequest,
  CreateSellerProductRequest,
  PresignUploadRequest,
  PresignUploadResponse,
  SellerClickHouseAnalytics,
  SellerDashboardResponse,
  SellerOrderItemRowDto,
  SellerVariantItemDto,
  UpdateSellerVariantRequest,
} from "@kart/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

async function parseOrThrow<T>(res: Response): Promise<T> {
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
  }
  return body;
}

export async function fetchSellerDashboard(accessToken: string): Promise<SellerDashboardResponse> {
  const res = await fetch(`${API_URL}/api/v1/seller/dashboard`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseOrThrow<SellerDashboardResponse>(res);
}

export async function fetchSellerAnalytics(
  accessToken: string
): Promise<SellerClickHouseAnalytics> {
  const res = await fetch(`${API_URL}/api/v1/seller/analytics`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseOrThrow<SellerClickHouseAnalytics>(res);
}

export async function fetchSellerProducts(accessToken: string): Promise<SellerVariantItemDto[]> {
  const res = await fetch(`${API_URL}/api/v1/seller/products`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseOrThrow<{ variants: SellerVariantItemDto[] }>(res);
  return data.variants;
}

export async function uploadSellerImageDirect(
  accessToken: string,
  file: File
): Promise<{ objectKey: string; previewUrl: string }> {
  const presignReq: PresignUploadRequest = {
    fileName: file.name,
    contentType: file.type as PresignUploadRequest["contentType"],
    fileSizeBytes: file.size,
  };

  const presignRes = await fetch(`${API_URL}/api/v1/seller/media/presign`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(presignReq),
  });
  const presigned = await parseOrThrow<PresignUploadResponse>(presignRes);

  const putRes = await fetch(presigned.uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": file.type,
    },
    body: file,
  });

  if (!putRes.ok) {
    throw new Error(`Direct SeaweedFS upload failed (${putRes.status})`);
  }

  return {
    objectKey: presigned.objectKey,
    previewUrl: presigned.previewUrl,
  };
}

export async function createSellerProduct(
  accessToken: string,
  input: CreateSellerProductRequest
): Promise<{
  productId: string;
  variantId: string;
  productSlug: string;
  variantSlug: string;
  sku: string;
}> {
  const res = await fetch(`${API_URL}/api/v1/seller/products`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });
  return parseOrThrow(res);
}

export async function updateSellerVariant(
  accessToken: string,
  variantId: string,
  input: UpdateSellerVariantRequest
): Promise<SellerVariantItemDto> {
  const res = await fetch(`${API_URL}/api/v1/seller/variants/${variantId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });
  const data = await parseOrThrow<{ variant: SellerVariantItemDto }>(res);
  return data.variant;
}

export async function fetchSellerOrders(accessToken: string): Promise<SellerOrderItemRowDto[]> {
  const res = await fetch(`${API_URL}/api/v1/seller/orders`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseOrThrow<{ orders: SellerOrderItemRowDto[] }>(res);
  return data.orders;
}

export async function advanceSellerOrderStatus(
  accessToken: string,
  orderItemId: string,
  nextStatus: AdvanceSellerOrderStatusRequest["nextStatus"]
): Promise<{ orderId: string; orderItemId: string; itemStatus: string; orderStatus: string }> {
  const res = await fetch(`${API_URL}/api/v1/seller/orders/${orderItemId}/status`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ nextStatus }),
  });
  return parseOrThrow(res);
}
