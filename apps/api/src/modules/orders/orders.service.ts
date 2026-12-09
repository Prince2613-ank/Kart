import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { AppError } from "../../common/errors/AppError.js";
import { env } from "../../config/env.js";
import { recordAnalyticsEvent } from "../../db/clickhouse.js";
import { inventoryDb, ordersDb } from "../../db/client.js";
import { inventory } from "../../db/schema/inventory.js";
import { orderItems, orders, payments } from "../../db/schema/orders.js";
import { s3Client } from "../../lib/clients.js";
import { kartQueue } from "../../lib/queue.js";

const CANCELLABLE_STATUSES = new Set(["CREATED", "PAYMENT_PENDING", "CONFIRMED", "PACKED"]);

export const ordersService = {
  async listUserOrders(userId: string) {
    const orderList = await ordersDb
      .select()
      .from(orders)
      .where(eq(orders.userId, userId))
      .orderBy(desc(orders.createdAt));

    if (orderList.length === 0) return [];

    const orderIds = orderList.map((o) => o.id);
    const items = await ordersDb
      .select()
      .from(orderItems)
      .where(inArray(orderItems.orderId, orderIds));

    const itemsByOrder = new Map<string, typeof items>();
    for (const item of items) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    return orderList.map((o) => {
      const oItems = itemsByOrder.get(o.id) ?? [];
      return {
        ...o,
        itemCount: oItems.reduce((sum, i) => sum + i.quantity, 0),
        firstItemTitle: oItems[0]?.titleSnapshot ?? "Order Items",
        invoiceReady: Boolean(o.invoiceKey),
      };
    });
  },

  async getOrderDetail(userId: string, orderId: string) {
    const order = await ordersDb.query.orders.findFirst({
      where: and(eq(orders.id, orderId), eq(orders.userId, userId)),
    });

    if (!order) {
      throw AppError.notFound("Order not found");
    }

    const [items, payment] = await Promise.all([
      ordersDb.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      ordersDb.query.payments.findFirst({ where: eq(payments.orderId, order.id) }),
    ]);

    return {
      order: {
        ...order,
        invoiceReady: Boolean(order.invoiceKey),
      },
      items,
      payment: payment ?? null,
    };
  },

  async cancelOrder(userId: string, orderId: string) {
    // 1. Lock order inside Orders DB
    const txResult = await ordersDb.transaction(async (tx) => {
      const lockedOrders = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
        .for("update");

      const order = lockedOrders[0];
      if (!order) {
        throw AppError.notFound("Order not found");
      }

      if (!CANCELLABLE_STATUSES.has(order.status)) {
        throw AppError.conflict(`Order in status '${order.status}' cannot be cancelled`);
      }

      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, order.id));
      const wasPendingPayment = order.status === "PAYMENT_PENDING";

      await tx
        .update(orders)
        .set({ status: "CANCELLED", updatedAt: new Date() })
        .where(eq(orders.id, order.id));

      await tx
        .update(orderItems)
        .set({ status: "CANCELLED" })
        .where(eq(orderItems.orderId, order.id));

      const payment = await tx.query.payments.findFirst({
        where: eq(payments.orderId, order.id),
      });
      if (payment) {
        const nextPayStatus = payment.status === "SUCCESS" ? "REFUNDED" : "FAILED";
        await tx
          .update(payments)
          .set({ status: nextPayStatus, updatedAt: new Date() })
          .where(eq(payments.id, payment.id));
      }

      return {
        orderId: order.id,
        wasPendingPayment,
        items,
      };
    });

    // 2. Compensating Inventory DB stock restore across domain boundary
    await inventoryDb.transaction(async (invTx) => {
      for (const item of txResult.items) {
        await invTx
          .update(inventory)
          .set({
            availableQty: sql`${inventory.availableQty} + ${item.quantity}`,
            ...(txResult.wasPendingPayment
              ? { reservedQty: sql`GREATEST(0, ${inventory.reservedQty} - ${item.quantity})` }
              : {}),
            version: sql`${inventory.version} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(inventory.variantId, item.variantId));
      }
    });

    void Promise.allSettled(
      txResult.items.map((item) =>
        recordAnalyticsEvent({
          eventType: "ORDER_CANCELLED",
          userId,
          sellerId: item.sellerId,
          variantId: item.variantId,
          revenuePaise: item.unitPricePaise * item.quantity,
          quantity: item.quantity,
        })
      )
    );

    await Promise.all(
      txResult.items.map((item) =>
        kartQueue.add("sync-search-variant", {
          type: "SYNC_SEARCH_VARIANT",
          variantId: item.variantId,
        })
      )
    );

    return this.getOrderDetail(userId, txResult.orderId);
  },

  async requestReturn(userId: string, orderId: string, reason: string) {
    await ordersDb.transaction(async (tx) => {
      const lockedOrders = await tx
        .select()
        .from(orders)
        .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
        .for("update");

      const order = lockedOrders[0];
      if (!order) {
        throw AppError.notFound("Order not found");
      }
      if (order.status !== "DELIVERED") {
        throw AppError.conflict(
          `Return can only be requested for DELIVERED orders (current: '${order.status}')`
        );
      }

      await tx
        .update(orders)
        .set({
          status: "RETURN_REQUESTED",
          returnReason: reason,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));

      await tx
        .update(orderItems)
        .set({ status: "RETURN_REQUESTED" })
        .where(eq(orderItems.orderId, order.id));
    });

    return this.getOrderDetail(userId, orderId);
  },

  async getInvoiceDownloadUrl(userId: string, orderId: string) {
    const order = await ordersDb.query.orders.findFirst({
      where: and(eq(orders.id, orderId), eq(orders.userId, userId)),
    });

    if (!order) {
      throw AppError.notFound("Order not found");
    }

    if (!order.invoiceKey) {
      throw AppError.conflict(
        "Tax invoice is still being generated in the background. Please try again in a few seconds."
      );
    }

    const command = new GetObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: order.invoiceKey,
      ResponseContentDisposition: `inline; filename="Invoice-${order.orderNumber}.pdf"`,
    });

    const downloadUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });
    return {
      orderNumber: order.orderNumber,
      invoiceKey: order.invoiceKey,
      downloadUrl,
      expiresInSeconds: 300,
    };
  },
};
