import { Pool } from "pg";
import { handleSyncSearchVariant } from "./syncSearchVariant.js";

const pgPool = new Pool({
  connectionString:
    process.env.DATABASE_URL ?? "postgresql://kart:kart_dev_pass@localhost:5433/kart_db",
});

export async function handleExpireUnpaidOrder(orderId: string): Promise<void> {
  const client = await pgPool.connect();
  const variantIdsToSync: string[] = [];

  try {
    await client.query("BEGIN");

    const orderRes = await client.query<{ id: string; status: string }>(
      "SELECT id, status FROM orders WHERE id = $1 FOR UPDATE",
      [orderId]
    );
    const order = orderRes.rows[0];

    if (!order || order.status !== "PAYMENT_PENDING") {
      await client.query("COMMIT");
      return;
    }

    const itemsRes = await client.query<{ variant_id: string; quantity: number }>(
      "SELECT variant_id, quantity FROM order_items WHERE order_id = $1",
      [orderId]
    );

    for (const item of itemsRes.rows) {
      await client.query(
        `UPDATE inventory
         SET available_qty = available_qty + $1,
             reserved_qty = GREATEST(0, reserved_qty - $1),
             version = version + 1,
             updated_at = NOW()
         WHERE variant_id = $2`,
        [item.quantity, item.variant_id]
      );
      variantIdsToSync.push(item.variant_id);
    }

    await client.query("UPDATE orders SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1", [
      orderId,
    ]);
    await client.query("UPDATE order_items SET status = 'CANCELLED' WHERE order_id = $1", [
      orderId,
    ]);
    await client.query(
      "UPDATE payments SET status = 'FAILED', updated_at = NOW() WHERE order_id = $1 AND status = 'PENDING'",
      [orderId]
    );

    await client.query("COMMIT");
    console.info(`[worker] Expired unpaid order=${orderId} and restored reserved stock`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  for (const variantId of variantIdsToSync) {
    await handleSyncSearchVariant(variantId);
  }
}
