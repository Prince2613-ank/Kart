import { inventoryPool, ordersPool } from "../lib/clients.js";
import { handleSyncSearchVariant } from "./syncSearchVariant.js";

export async function handleExpireUnpaidOrder(orderId: string): Promise<void> {
  const ordersClient = await ordersPool.connect();
  let itemsToRestore: Array<{ variant_id: string; quantity: number }> = [];

  try {
    await ordersClient.query("BEGIN");

    const orderRes = await ordersClient.query<{ id: string; status: string }>(
      "SELECT id, status FROM orders WHERE id = $1 FOR UPDATE",
      [orderId]
    );
    const order = orderRes.rows[0];

    if (!order || order.status !== "PAYMENT_PENDING") {
      await ordersClient.query("COMMIT");
      return;
    }

    const itemsRes = await ordersClient.query<{ variant_id: string; quantity: number }>(
      "SELECT variant_id, quantity FROM order_items WHERE order_id = $1",
      [orderId]
    );
    itemsToRestore = itemsRes.rows;

    await ordersClient.query(
      "UPDATE orders SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1",
      [orderId]
    );
    await ordersClient.query("UPDATE order_items SET status = 'CANCELLED' WHERE order_id = $1", [
      orderId,
    ]);
    await ordersClient.query(
      "UPDATE payments SET status = 'FAILED', updated_at = NOW() WHERE order_id = $1 AND status = 'PENDING'",
      [orderId]
    );

    await ordersClient.query("COMMIT");
  } catch (err) {
    await ordersClient.query("ROLLBACK");
    throw err;
  } finally {
    ordersClient.release();
  }

  // Compensating inventory release on isolated Inventory DB
  const invClient = await inventoryPool.connect();
  try {
    await invClient.query("BEGIN");
    for (const item of itemsToRestore) {
      await invClient.query(
        `UPDATE inventory
         SET available_qty = available_qty + $1,
             reserved_qty = GREATEST(0, reserved_qty - $1),
             version = version + 1,
             updated_at = NOW()
         WHERE variant_id = $2`,
        [item.quantity, item.variant_id]
      );
    }
    await invClient.query("COMMIT");
    console.info(`[worker] Expired unpaid order=${orderId} and restored reserved stock`);
  } catch (err) {
    await invClient.query("ROLLBACK");
    throw err;
  } finally {
    invClient.release();
  }

  for (const item of itemsToRestore) {
    await handleSyncSearchVariant(item.variant_id);
  }
}
