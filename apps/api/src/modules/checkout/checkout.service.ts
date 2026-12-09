import crypto from "node:crypto";
import type { CheckoutRequest, CheckoutResponse } from "@kart/shared";
import { and, eq, sql } from "drizzle-orm";
import { AppError } from "../../common/errors/AppError.js";
import { db } from "../../db/client.js";
import {
  cartItems,
  carts,
  coupons,
  inventory,
  orderItems,
  orders,
  payments,
  productVariants,
} from "../../db/schema/index.js";
import { valkey } from "../../lib/clients.js";
import { kartQueue } from "../../lib/queue.js";
import { addressesRepository } from "../addresses/addresses.repository.js";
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

      // Retry briefly (up to ~1.2s) if another request holds the short lock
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

export const checkoutService = {
  async placeOrder(
    userId: string,
    idempotencyKey: string,
    input: CheckoutRequest
  ): Promise<CheckoutResponse> {
    // 1. Fast Idempotency Check before acquiring locks
    const existingOrder = await db.query.orders.findFirst({
      where: eq(orders.idempotencyKey, idempotencyKey),
    });
    if (existingOrder) {
      if (existingOrder.userId !== userId) {
        throw AppError.conflict("Idempotency-Key belongs to another user");
      }
      const existingPayment = await db.query.payments.findFirst({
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

    // 2. Verify Address ownership
    const address = await addressesRepository.findByIdAndUser(input.addressId, userId);
    if (!address) {
      throw AppError.notFound("Delivery address not found");
    }

    // 3. Load active Cart items
    const cart = await db.query.carts.findFirst({
      where: eq(carts.userId, userId),
    });
    if (!cart) {
      throw AppError.badRequest("Your cart is empty");
    }

    const activeCartRows = await db
      .select({
        cartItemId: cartItems.id,
        variantId: productVariants.id,
        sellerId: productVariants.sellerId,
        title: productVariants.title,
        attributes: productVariants.attributes,
        mrpPaise: productVariants.mrpPaise,
        sellingPricePaise: productVariants.sellingPricePaise,
        quantity: cartItems.quantity,
        isActive: productVariants.isActive,
      })
      .from(cartItems)
      .innerJoin(productVariants, eq(cartItems.variantId, productVariants.id))
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.savedForLater, false)));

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
      const txResult = await db.transaction(async (tx) => {
        // Re-check idempotency inside transaction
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
            variantIds: [] as string[],
          };
        }

        let totalMrpPaise = 0;
        let subtotalSellingPaise = 0;

        // Lock each inventory row with SELECT ... FOR UPDATE
        for (const item of sortedItems) {
          if (!item.isActive) {
            throw AppError.conflict(`'${item.title}' is no longer available`);
          }

          const invRows = await tx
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
            await tx
              .update(inventory)
              .set({
                availableQty: sql`${inventory.availableQty} - ${item.quantity}`,
                version: sql`${inventory.version} + 1`,
                updatedAt: new Date(),
              })
              .where(eq(inventory.variantId, item.variantId));
          } else {
            await tx
              .update(inventory)
              .set({
                availableQty: sql`${inventory.availableQty} - ${item.quantity}`,
                reservedQty: sql`${inventory.reservedQty} + ${item.quantity}`,
                version: sql`${inventory.version} + 1`,
                updatedAt: new Date(),
              })
              .where(eq(inventory.variantId, item.variantId));
          }

          totalMrpPaise += item.mrpPaise * item.quantity;
          subtotalSellingPaise += item.sellingPricePaise * item.quantity;
        }

        const mrpSavingsPaise = Math.max(0, totalMrpPaise - subtotalSellingPaise);
        let couponDiscountPaise = 0;
        const normalizedCoupon = input.couponCode?.trim().toUpperCase() || null;

        if (normalizedCoupon) {
          const couponRow = await tx.query.coupons.findFirst({
            where: and(eq(coupons.code, normalizedCoupon), eq(coupons.isActive, true)),
          });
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

        const discountedSellingPaise = Math.max(0, subtotalSellingPaise - couponDiscountPaise);
        const discountPaise = mrpSavingsPaise + couponDiscountPaise;
        const deliveryFeePaise =
          subtotalSellingPaise >= FREE_DELIVERY_THRESHOLD_PAISE ? 0 : DELIVERY_FEE_PAISE;
        const totalPaise = discountedSellingPaise + deliveryFeePaise;
        const orderStatus = isCod ? ("CONFIRMED" as const) : ("PAYMENT_PENDING" as const);
        const cleanGstin = input.buyerGstin?.trim() ? input.buyerGstin.trim().toUpperCase() : null;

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

        // Clear active cart items (keep savedForLater items intact)
        await tx
          .delete(cartItems)
          .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.savedForLater, false)));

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
          variantIds: sortedItems.map((i) => i.variantId),
        };
      });

      if (!txResult.isReplay) {
        if (isCod) {
          await kartQueue.add("order-confirmed", {
            type: "ORDER_CONFIRMED",
            orderId: txResult.response.orderId,
            userId,
          });
        } else {
          await kartQueue.add(
            "expire-unpaid-order",
            {
              type: "EXPIRE_UNPAID_ORDER",
              orderId: txResult.response.orderId,
            },
            { delay: UNPAID_EXPIRY_DELAY_MS }
          );
        }

        await Promise.all(
          txResult.variantIds.map((variantId) =>
            kartQueue.add("sync-search-variant", {
              type: "SYNC_SEARCH_VARIANT",
              variantId,
            })
          )
        );
      }

      return txResult.response;
    } finally {
      await releaseLocks(lockKeys, lockToken);
    }
  },
};
