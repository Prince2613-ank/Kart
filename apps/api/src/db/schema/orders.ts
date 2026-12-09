import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { orderStatusEnum, paymentGatewayEnum, paymentStatusEnum } from "./enums.js";

export { orderStatusEnum, paymentGatewayEnum, paymentStatusEnum };

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderNumber: varchar("order_number", { length: 40 }).notNull().unique(),
    // Opaque reference to kart_identity_db.users (no cross-database foreign key)
    userId: uuid("user_id").notNull(),
    addressSnapshot: jsonb("address_snapshot").$type<Record<string, string>>().notNull(),
    subtotalPaise: integer("subtotal_paise").notNull(),
    discountPaise: integer("discount_paise").notNull().default(0),
    deliveryFeePaise: integer("delivery_fee_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull(),
    status: orderStatusEnum("status").notNull().default("CREATED"),
    idempotencyKey: varchar("idempotency_key", { length: 128 }).notNull().unique(),
    invoiceKey: text("invoice_key"),
    couponCode: varchar("coupon_code", { length: 40 }),
    buyerGstin: varchar("buyer_gstin", { length: 20 }),
    returnReason: text("return_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("orders_user_id_idx").on(table.userId),
    index("orders_status_created_idx").on(table.status, table.createdAt),
  ]
);

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    // Opaque references to MongoDB variants and Identity DB sellers
    variantId: uuid("variant_id").notNull(),
    sellerId: uuid("seller_id").notNull(),
    titleSnapshot: varchar("title_snapshot", { length: 280 }).notNull(),
    attributesSnapshot: jsonb("attributes_snapshot").$type<Record<string, string>>().notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    quantity: integer("quantity").notNull(),
    status: orderStatusEnum("status").notNull().default("CREATED"),
  },
  (table) => [
    index("order_items_order_id_idx").on(table.orderId),
    index("order_items_seller_id_idx").on(table.sellerId),
  ]
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    gateway: paymentGatewayEnum("gateway").notNull(),
    gatewayOrderId: varchar("gateway_order_id", { length: 120 }),
    gatewayPaymentId: varchar("gateway_payment_id", { length: 120 }).unique(),
    status: paymentStatusEnum("status").notNull().default("PENDING"),
    amountPaise: integer("amount_paise").notNull(),
    rawWebhook: jsonb("raw_webhook").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("payments_order_id_idx").on(table.orderId)]
);

/** Transactional Outbox ensuring Saga/BullMQ events never split-brain from Order commits. */
export const outboxEvents = pgTable(
  "outbox_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventType: varchar("event_type", { length: 80 }).notNull(),
    aggregateId: uuid("aggregate_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: varchar("status", { length: 24 }).notNull().default("PENDING"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (table) => [index("outbox_status_created_idx").on(table.status, table.createdAt)]
);
