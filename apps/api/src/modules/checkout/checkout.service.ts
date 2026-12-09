import crypto from "node:crypto";
import type { CheckoutRequest, CheckoutResponse } from "@kart/shared";
import { eq, sql } from "drizzle-orm";
import { AppError } from "../../common/errors/AppError.js";
import { inventoryDb, ordersDb } from "../../db/client.js";
import { getMongoCollections } from "../../db/mongo.js";
import { inventory } from "../../db/schema/inventory.js";
import { orderItems, orders, outboxEvents, payments } from "../../db/schema/orders.js";
import { valkey } from "../../lib/clients.js";
import { kartQueue } from "../../lib/queue.js";
import { addressesRepository } from "../addresses/addresses.repository.js";
import { cartRepository } from "../cart/cart.repository.js";
import { computeCouponDiscountPaise } from "../commerce/commerce.service.js";

const FREE_DELIVERY_THRESHOLD_PAISE = 49900;
const DELIVERY_FEE_PAISE = 4000;
const LOCK_TTL_MS = 5000;
const UNPAID_EXPIRY_DELAY_MS = 15 * 60 * 1000;

const UNLOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

async function acquireVariantLocks(variantIds: string[], token: string): Promise<string[]> {
  if (valkey.status === "wait") await valkey.connect();
  const acquiredKeys: string[] = [];

  try {
    for (const variantId of variantIds) {
      const key = `lock:inventory:${variantId}`;
      let acquired = false;

      for (let attempt = 0; attempt < 15; attempt++) {
        const res = await valkey.set(key, token, "PX", LOCK_TTL_MS, "NX");
        if (res === "OK") {
          acquired = true;
          break;
        }
        await new Promise((r) => setTimeout(r, 80));
      }

      if (!acquired) {
        throw AppError.conflict("High demand on this item right now. Please try again.");
      }
      acquiredKeys.push(key);
    }
    return acquiredKeys;
  } catch (err) {
    await releaseLocks(acquiredKeys, token);
    throw err;
  }
}

async function releaseLocks(keys: string[], token: string): Promise<void> {
  if (keys.length === 0) return;
  await Promise.allSettled(keys.map((key) => valkey.eval(UNLOCK_LUA, 1, key, token)));
}

function generateOrderNumber(): string {
  const randomPart = crypto.randomInt(100000, 999999);
  return `OD${Date.now().toString().slice(-6)}${randomPart}`;
}

async function compensateInventoryReservation(
  items: Array<{ variantId: string; quantity: number }>,
  isCod: boolean
) {
  if (items.length === 0) return;
  await inventoryDb.transaction(async (invTx) => {
    for (const item of items) {
      await invTx
        .update(inventory)
        .set({
          availableQty: sql`${inventory.availableQty} + ${item.quantity}`,
          ...(!isCod
            ? { reservedQty: sql`GREATEST(0, ${inventory.reservedQty} - ${item.quantity})` }
            : {}),
          version: sql`${inventory.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(inventory.variantId, item.variantId));
    }
  });
}

export const checkoutService = {
  async placeOrder(
    userId: string,
    idempotencyKey: string,
    input: CheckoutRequest
  ): Promise<CheckoutResponse> {
    // 1. Fast Idempotency Check in Orders DB
    const existingOrder = await ordersDb.query.orders.findFirst({
      where: eq(orders.idempotencyKey, idempotencyKey),
    });
    if (existingOrder) {
      if (existingOrder.userId !== userId) {
        throw AppError.conflict("Idempotency-Key belongs to another user");
      }
      const existingPayment = await ordersDb.query.payments.findFirst({
        where: eq(payments.orderId, existingOrder.id),
      });
      return {
        orderId: existingOrder.id,
        orderNumber: existingOrder.orderNumber,
        status: existingOrder.status,
        totalPaise: existingOrder.totalPaise,
        paymentId: existingPayment!.id,
        gateway: existingPayment!.gateway,
        paymentUrl: existingPayment!.gateway === "COD" ? null : `/mock-pay/${existingPayment!.id}`,
        idempotentReplay: true,
      };
    }

    // 2. Verify Delivery Address in Identity DB
    const address = await addressesRepository.findByIdAndUser(input.addressId, userId);
    if (!address) {
      throw AppError.notFound("Delivery address not found");
    }

    // 3. Load active Cart items from Valkey + Catalog docs from MongoDB
    const cartRows = await cartRepository.findCartItemsWithDetails(userId);
    const activeCartRows = cartRows.filter((row) => !row.savedForLater);

    if (activeCartRows.length === 0) {
      throw AppError.badRequest("Your cart has no active items for checkout");
    }

    // Sort deterministically by variantId to eliminate multi-item deadlocks
    const sortedItems = [...activeCartRows].sort((a, b) => a.variantId.localeCompare(b.variantId));
    const lockToken = crypto.randomUUID();
    const lockKeys = await acquireVariantLocks(
      sortedItems.map((i) => i.variantId),
      lockToken
    );

    const isCod = input.paymentMethod === "COD";

    try {
      let totalMrpPaise = 0;
      let subtotalSellingPaise = 0;

      for (const item of sortedItems) {
        if (!item.isActive) {
          throw AppError.conflict(`'${item.title}' is no longer available`);
        }
        totalMrpPaise += item.mrpPaise * item.quantity;
        subtotalSellingPaise += item.sellingPricePaise * item.quantity;
      }

      const mrpSavingsPaise = Math.max(0, totalMrpPaise - subtotalSellingPaise);
      let couponDiscountPaise = 0;
      const normalizedCoupon = input.couponCode?.trim().toUpperCase() || null;

      if (normalizedCoupon) {
        const { coupons } = await getMongoCollections();
        const couponRow = await coupons.findOne({ code: normalizedCoupon, isActive: true });
        if (!couponRow) {
          throw AppError.badRequest(`Coupon '${normalizedCoupon}' is invalid or expired`);
        }
        if (subtotalSellingPaise < couponRow.minOrderPaise) {
          throw AppError.badRequest(
            `Coupon '${normalizedCoupon}' requires a minimum order of ₹${Math.ceil(
              couponRow.minOrderPaise / 100
            ).toLocaleString("en-IN")}`
          );
        }
        couponDiscountPaise = computeCouponDiscountPaise(couponRow, subtotalSellingPaise);
      }

      // Saga Step 1: Reserve Stock atomically inside Inventory DB
      const reservedList: Array<{ variantId: string; quantity: number }> = [];
      await inventoryDb.transaction(async (invTx) => {
        for (const item of sortedItems) {
          const invRows = await invTx
            .select()
            .from(inventory)
            .where(eq(inventory.variantId, item.variantId))
            .for("update");

          const inv = invRows[0];
          if (!inv || inv.availableQty < item.quantity) {
            throw AppError.conflict(
              `Insufficient stock for '${item.title}' (available: ${inv?.availableQty ?? 0})`
            );
          }

          if (isCod) {
            await invTx
              .update(inventory)
              .set({
                availableQty: sql`${inventory.availableQty} - ${item.quantity}`,
                version: sql`${inventory.version} + 1`,
                updatedAt: new Date(),
              })
              .where(eq(inventory.variantId, item.variantId));
          } else {
            await invTx
              .update(inventory)
              .set({
                availableQty: sql`${inventory.availableQty} - ${item.quantity}`,
                reservedQty: sql`${inventory.reservedQty} + ${item.quantity}`,
                version: sql`${inventory.version} + 1`,
                updatedAt: new Date(),
              })
              .where(eq(inventory.variantId, item.variantId));
          }

          reservedList.push({ variantId: item.variantId, quantity: item.quantity });
        }
      });

      // Saga Step 2: Commit Order + Payment + Outbox in Orders DB (with Compensating Rollback!)
      const discountedSellingPaise = Math.max(0, subtotalSellingPaise - couponDiscountPaise);
      const discountPaise = mrpSavingsPaise + couponDiscountPaise;
      const deliveryFeePaise =
        subtotalSellingPaise >= FREE_DELIVERY_THRESHOLD_PAISE ? 0 : DELIVERY_FEE_PAISE;
      const totalPaise = discountedSellingPaise + deliveryFeePaise;
      const orderStatus = isCod ? ("CONFIRMED" as const) : ("PAYMENT_PENDING" as const);
      const cleanGstin = input.buyerGstin?.trim() ? input.buyerGstin.trim().toUpperCase() : null;

      let orderResult: {
        response: CheckoutResponse;
        isReplay: boolean;
        outboxId: string | null;
      };

      try {
        orderResult = await ordersDb.transaction(async (tx) => {
          const replay = await tx.query.orders.findFirst({
            where: eq(orders.idempotencyKey, idempotencyKey),
          });
          if (replay) {
            const replayPayment = await tx.query.payments.findFirst({
              where: eq(payments.orderId, replay.id),
            });
            return {
              response: {
                orderId: replay.id,
                orderNumber: replay.orderNumber,
                status: replay.status,
                totalPaise: replay.totalPaise,
                paymentId: replayPayment!.id,
                gateway: replayPayment!.gateway,
                paymentUrl:
                  replayPayment!.gateway === "COD" ? null : `/mock-pay/${replayPayment!.id}`,
                idempotentReplay: true,
              } satisfies CheckoutResponse,
              isReplay: true,
              outboxId: null,
            };
          }

          const [order] = await tx
            .insert(orders)
            .values({
              orderNumber: generateOrderNumber(),
              userId,
              addressSnapshot: {
                fullName: address.fullName,
                phone: address.phone,
                pincode: address.pincode,
                line1: address.line1,
                line2: address.line2 ?? "",
                city: address.city,
                state: address.state,
                addressType: address.addressType,
              },
              subtotalPaise: totalMrpPaise,
              discountPaise,
              deliveryFeePaise,
              totalPaise,
              status: orderStatus,
              idempotencyKey,
              couponCode: normalizedCoupon,
              buyerGstin: cleanGstin,
            })
            .returning();

          await tx.insert(orderItems).values(
            sortedItems.map((item) => ({
              orderId: order!.id,
              variantId: item.variantId,
              sellerId: item.sellerId,
              titleSnapshot: item.title,
              attributesSnapshot: item.attributes,
              unitPricePaise: item.sellingPricePaise,
              quantity: item.quantity,
              status: orderStatus,
            }))
          );

          const [payment] = await tx
            .insert(payments)
            .values({
              orderId: order!.id,
              gateway: input.paymentMethod,
              gatewayOrderId: `gw_${order!.orderNumber}`,
              status: "PENDING",
              amountPaise: totalPaise,
            })
            .returning();

          const [outbox] = await tx
            .insert(outboxEvents)
            .values({
              eventType: isCod ? "ORDER_CONFIRMED" : "EXPIRE_UNPAID_ORDER",
              aggregateId: order!.id,
              payload: { orderId: order!.id, userId },
              status: "PENDING",
            })
            .returning();

          return {
            response: {
              orderId: order!.id,
              orderNumber: order!.orderNumber,
              status: order!.status,
              totalPaise: order!.totalPaise,
              paymentId: payment!.id,
              gateway: payment!.gateway,
              paymentUrl: isCod ? null : `/mock-pay/${payment!.id}`,
              idempotentReplay: false,
            } satisfies CheckoutResponse,
            isReplay: false,
            outboxId: outbox!.id,
          };
        });
      } catch (err) {
        // Compensating transaction: undo inventory reservation if Orders DB failed
        await compensateInventoryReservation(reservedList, isCod);
        throw err;
      }

      if (orderResult.isReplay) {
        await compensateInventoryReservation(reservedList, isCod);
        return orderResult.response;
      }

      // Saga Step 3: Clear Valkey Cart active items + dispatch BullMQ jobs + mark Outbox published
      await cartRepository.clearActiveItems(userId);

      if (isCod) {
        await kartQueue.add("order-confirmed", {
          type: "ORDER_CONFIRMED",
          orderId: orderResult.response.orderId,
          userId,
        });
      } else {
        await kartQueue.add(
          "expire-unpaid-order",
          {
            type: "EXPIRE_UNPAID_ORDER",
            orderId: orderResult.response.orderId,
          },
          { delay: UNPAID_EXPIRY_DELAY_MS }
        );
      }

      if (orderResult.outboxId) {
        await ordersDb
          .update(outboxEvents)
          .set({ status: "PUBLISHED", publishedAt: new Date() })
          .where(eq(outboxEvents.id, orderResult.outboxId));
      }

      await Promise.all(
        sortedItems.map((item) =>
          kartQueue.add("sync-search-variant", {
            type: "SYNC_SEARCH_VARIANT",
            variantId: item.variantId,
          })
        )
      );

      return orderResult.response;
    } finally {
      await releaseLocks(lockKeys, lockToken);
    }
  },
};
