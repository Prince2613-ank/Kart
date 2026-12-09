import type {
  AddressDto,
  CheckoutRequest,
  CheckoutResponse,
  CreateAddressRequest,
  MockPaymentInfo,
} from "@kart/shared";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4001";

async function parseOrThrow<T>(res: Response): Promise<T> {
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) {
    throw new Error(body?.error?.message ?? `Request failed (${res.status})`);
  }
  return body;
}

export async function fetchAddresses(accessToken: string): Promise<AddressDto[]> {
  const res = await fetch(`${API_URL}/api/v1/addresses`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseOrThrow<{ addresses: AddressDto[] }>(res);
  return data.addresses;
}

export async function createAddress(
  accessToken: string,
  input: CreateAddressRequest
): Promise<AddressDto> {
  const res = await fetch(`${API_URL}/api/v1/addresses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(input),
  });
  const data = await parseOrThrow<{ address: AddressDto }>(res);
  return data.address;
}

export async function placeOrder(
  accessToken: string,
  idempotencyKey: string,
  input: CheckoutRequest
): Promise<CheckoutResponse> {
  const res = await fetch(`${API_URL}/api/v1/checkout`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(input),
  });
  return parseOrThrow<CheckoutResponse>(res);
}

export async function fetchMockPayment(paymentId: string): Promise<MockPaymentInfo> {
  const res = await fetch(`${API_URL}/api/v1/mock-gateway/payments/${paymentId}`);
  return parseOrThrow<MockPaymentInfo>(res);
}

export async function simulateMockPayment(
  paymentId: string,
  outcome: "SUCCESS" | "FAILED"
): Promise<{
  ok: boolean;
  idempotent: boolean;
  orderId: string;
  orderStatus: string;
  paymentStatus: string;
}> {
  const res = await fetch(`${API_URL}/api/v1/mock-gateway/payments/${paymentId}/simulate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ outcome }),
  });
  return parseOrThrow(res);
}

export interface OrderListItemDto {
  id: string;
  orderNumber: string;
  status: string;
  totalPaise: number;
  createdAt: string;
  itemCount: number;
  firstItemTitle: string;
  invoiceReady: boolean;
}

export interface OrderDetailDto {
  order: {
    id: string;
    orderNumber: string;
    status: string;
    subtotalPaise: number;
    discountPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
    addressSnapshot: Record<string, string>;
    createdAt: string;
    invoiceReady: boolean;
  };
  items: Array<{
    id: string;
    titleSnapshot: string;
    unitPricePaise: number;
    quantity: number;
    status: string;
  }>;
  payment: {
    id: string;
    gateway: string;
    status: string;
    amountPaise: number;
  } | null;
}

export async function fetchOrders(accessToken: string): Promise<OrderListItemDto[]> {
  const res = await fetch(`${API_URL}/api/v1/orders`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const data = await parseOrThrow<{ orders: OrderListItemDto[] }>(res);
  return data.orders;
}

export async function fetchOrderDetail(
  accessToken: string,
  orderId: string
): Promise<OrderDetailDto> {
  const res = await fetch(`${API_URL}/api/v1/orders/${orderId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseOrThrow<OrderDetailDto>(res);
}

export async function cancelOrderApi(
  accessToken: string,
  orderId: string
): Promise<OrderDetailDto> {
  const res = await fetch(`${API_URL}/api/v1/orders/${orderId}/cancel`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseOrThrow<OrderDetailDto>(res);
}

export async function fetchInvoiceUrlApi(
  accessToken: string,
  orderId: string
): Promise<{ downloadUrl: string; orderNumber: string; expiresInSeconds: number }> {
  const res = await fetch(`${API_URL}/api/v1/orders/${orderId}/invoice`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return parseOrThrow(res);
}
