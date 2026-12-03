import { pgEnum } from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["CUSTOMER", "SELLER", "ADMIN"]);

export const addressTypeEnum = pgEnum("address_type", ["HOME", "WORK"]);

export const orderStatusEnum = pgEnum("order_status", [
  "CREATED",
  "PAYMENT_PENDING",
  "CONFIRMED",
  "PACKED",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
  "RETURN_REQUESTED",
  "REFUNDED",
]);

export const paymentGatewayEnum = pgEnum("payment_gateway", [
  "MOCK_UPI",
  "MOCK_CARD",
  "MOCK_NETBANKING",
  "COD",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "PENDING",
  "SUCCESS",
  "FAILED",
  "REFUNDED",
]);

export const widgetTypeEnum = pgEnum("widget_type", [
  "HERO_CAROUSEL",
  "CATEGORY_STRIP",
  "DEALS_ROW",
  "GRID_4X4",
  "BANK_OFFER_STRIP",
]);
