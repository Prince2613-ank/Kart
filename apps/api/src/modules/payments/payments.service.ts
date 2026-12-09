import crypto from "node:crypto";
import type { MockPaymentInfo, PaymentWebhookPayload } from "@kart/shared";
import { eq, sql } from "drizzle-orm";
import { AppError } from "../../common/errors/AppError.js";
import { env } from "../../config/env.js";
import { inventoryDb, ordersDb } from "../../db/client.js";
import { inventory } from "../../db/schema/inventory.js";
import { orderItems, orders, payments } from "../../db/schema/orders.js";
import { kartQueue } from "../../lib/queue.js";

export function computeWebhookSignature(rawPayload: string): string {
  return crypto.createHmac("sha256", env.PAYMENT_WEBHOOK_SECRET).update(rawPayload).digest("hex");
}

export function verifyWebhookSignature(
  rawPayload: string,
  signatureHeader: string | undefined
): boolean {
  if (!signatureHeader) return false;
  const expected = computeWebhookSignature(rawPayload);
  const expectedBuf = Buffer.from(expected, "utf8");
  const receivedBuf = Buffer.from(signatureHeader.trim(), "utf8");
  if (expectedBuf.length !== receivedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, receivedBuf);
}

export const paymentsService = {
  async getMockPaymentInfo(paymentId: string): Promise<MockPaymentInfo> {
    const rows = await ordersDb
      .select({
        paymentId: payments.id,
        orderId: orders.id,
        orderNumber: orders.orderNumber,
        gateway: payments.gateway,
        gatewayOrderId: payments.gatewayOrderId,
        status: payments.status,
        orderStatus: orders.status,
        amountPaise: payments.amountPaise,
      })
      .from(payments)
      .innerJoin(orders, eq(payments.orderId, orders.id))
      .where(eq(payments.id, paymentId))
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw AppError.notFound("Payment session not found");
    }

    return {
      paymentId: row.paymentId,
      orderId: row.orderId,
      orderNumber: row.orderNumber,
      gateway: row.gateway,
      gatewayOrderId: row.gatewayOrderId ?? `gw_${row.orderNumber}`,
      status: row.status,
      orderStatus: row.orderStatus,
      amountPaise: row.amountPaise,
    };
  },

  async processWebhook(payload: PaymentWebhookPayload, rawBody: Record<string, unknown>) {
    const result = await ordersDb.transaction(async (tx) => {
      const payRows = await tx
        .select()
        .from(payments)
        .where(eq(payments.id, payload.paymentId))
        .for("update");

      const payment = payRows[0];
      if (!payment) {
        throw AppError.notFound("Payment record not found");
      }

      const orderRows = await tx
        .select()
        .from(orders)
        .where(eq(orders.id, payment.orderId))
        .for("update");
      const order = orderRows[0];
      if (!order) {
        throw AppError.notFound("Order record not found");
      }

      if (payment.status !== "PENDING") {
        return {
          ok: true,
          idempotent: true,
          orderId: order.id,
          orderStatus: order.status,
          paymentStatus: payment.status,
          userId: order.userId,
          items: [] as Array<{ variantId: string; quantity: number }>,
        };
      }

      if (payload.amountPaise !== payment.amountPaise) {
        throw AppError.badRequest("Webhook amount mismatch");
      }

      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));

      if (payload.status === "SUCCESS") {
        await tx
          .update(payments)
          .set({
            status: "SUCCESS",
            gatewayPaymentId: payload.gatewayPaymentId,
            rawWebhook: rawBody,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id));

        await tx
          .update(orders)
          .set({ status: "CONFIRMED", updatedAt: new Date() })
          .where(eq(orders.id, order.id));

        await tx
          .update(orderItems)
          .set({ status: "CONFIRMED" })
          .where(eq(orderItems.orderId, order.id));

        return {
          ok: true,
          idempotent: false,
          orderId: order.id,
          orderStatus: "CONFIRMED" as const,
          paymentStatus: "SUCCESS" as const,
          userId: order.userId,
          items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        };
      } else {
        await tx
          .update(payments)
          .set({
            status: "FAILED",
            gatewayPaymentId: payload.gatewayPaymentId,
            rawWebhook: rawBody,
            updatedAt: new Date(),
          })
          .where(eq(payments.id, payment.id));

        await tx
          .update(orders)
          .set({ status: "CANCELLED", updatedAt: new Date() })
          .where(eq(orders.id, order.id));

        await tx
          .update(orderItems)
          .set({ status: "CANCELLED" })
          .where(eq(orderItems.orderId, order.id));

        return {
          ok: true,
          idempotent: false,
          orderId: order.id,
          orderStatus: "CANCELLED" as const,
          paymentStatus: "FAILED" as const,
          userId: order.userId,
          items: items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        };
      }
    });

    if (!result.idempotent) {
      // Saga step against Inventory DB: commit reservation OR restore stock on payment failure
      await inventoryDb.transaction(async (invTx) => {
        for (const item of result.items) {
          if (result.orderStatus === "CONFIRMED") {
            await invTx
              .update(inventory)
              .set({
                reservedQty: sql`GREATEST(0, ${inventory.reservedQty} - ${item.quantity})`,
                version: sql`${inventory.version} + 1`,
                updatedAt: new Date(),
              })
              .where(eq(inventory.variantId, item.variantId));
          } else {
            await invTx
              .update(inventory)
              .set({
                availableQty: sql`${inventory.availableQty} + ${item.quantity}`,
                reservedQty: sql`GREATEST(0, ${inventory.reservedQty} - ${item.quantity})`,
                version: sql`${inventory.version} + 1`,
                updatedAt: new Date(),
              })
              .where(eq(inventory.variantId, item.variantId));
          }
        }
      });

      if (result.orderStatus === "CONFIRMED") {
        await kartQueue.add("order-confirmed", {
          type: "ORDER_CONFIRMED",
          orderId: result.orderId,
          userId: result.userId,
        });
      }

      await Promise.all(
        result.items.map((item) =>
          kartQueue.add("sync-search-variant", {
            type: "SYNC_SEARCH_VARIANT",
            variantId: item.variantId,
          })
        )
      );
    }

    return {
      ok: result.ok,
      idempotent: result.idempotent,
      orderId: result.orderId,
      orderStatus: result.orderStatus,
      paymentStatus: result.paymentStatus,
      userId: result.userId,
      variantIds: result.items.map((i) => i.variantId),
    };
  },
};
