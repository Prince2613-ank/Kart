import crypto from "node:crypto";
import nodemailer from "nodemailer";
import {
  clickhouse,
  getMongoCatalogDb,
  identityPool,
  neo4jDriver,
  ordersPool,
} from "../lib/clients.js";
import { uploadPdfBuffer } from "../lib/s3.js";
import { renderInvoiceHtml } from "../templates/invoice.html.js";

const gotenbergUrl = process.env.GOTENBERG_URL ?? "http://localhost:3005";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST ?? "localhost",
  port: Number(process.env.SMTP_PORT ?? 1025),
  secure: false,
});

async function htmlToPdfViaGotenberg(html: string): Promise<Buffer> {
  const form = new FormData();
  form.append("files", new Blob([html], { type: "text/html" }), "index.html");

  const res = await fetch(`${gotenbergUrl}/forms/chromium/convert/html`, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gotenberg PDF conversion failed (${res.status}): ${errText}`);
  }

  return Buffer.from(await res.arrayBuffer());
}

async function recordOrderGraphAndAnalytics(
  orderId: string,
  userId: string,
  items: Array<{
    variantId: string;
    sellerId: string;
    quantity: number;
    unitPricePaise: number;
  }>
) {
  try {
    const mongoDb = await getMongoCatalogDb();
    const variantIds = Array.from(new Set(items.map((i) => i.variantId)));
    const variants = await mongoDb
      .collection<{ _id: string; productId: string }>("product_variants")
      .find({ _id: { $in: variantIds } })
      .toArray();
    const variantToProduct = new Map(variants.map((v) => [v._id, v.productId]));

    // 1. ClickHouse OLAP Revenue Event
    await clickhouse.insert({
      table: "analytics_events",
      values: items.map((item) => ({
        event_id: crypto.randomUUID(),
        event_type: "ORDER_CONFIRMED",
        user_id: userId,
        seller_id: item.sellerId,
        product_id: variantToProduct.get(item.variantId) ?? "",
        variant_id: item.variantId,
        query: "",
        revenue_paise: item.unitPricePaise * item.quantity,
        quantity: item.quantity,
      })),
      format: "JSONEachRow",
    });

    // 2. Neo4j Co-Purchase & Purchase Graph
    const productIds = Array.from(
      new Set(
        items
          .map((i) => variantToProduct.get(i.variantId))
          .filter((pid): pid is string => Boolean(pid))
      )
    );
    if (productIds.length > 0) {
      const session = neo4jDriver.session();
      try {
        await session.run(
          `
          MERGE (u:User {id: $userId})
          MERGE (o:Order {id: $orderId})
          MERGE (u)-[:PLACED]->(o)
          WITH u, o
          UNWIND $productIds AS pid
          MERGE (p:Product {id: pid})
          MERGE (u)-[b:BOUGHT]->(p)
          SET b.lastBoughtAt = datetime(), b.count = coalesce(b.count, 0) + 1
          MERGE (o)-[:CONTAINS]->(p)
          `,
          { userId, orderId, productIds }
        );
      } finally {
        await session.close();
      }
    }
  } catch (err) {
    console.warn("[worker] Non-fatal OLAP/Graph tracking error:", (err as Error).message);
  }
}

export async function handleOrderConfirmed(orderId: string): Promise<void> {
  // 1. Orders DB query (no cross-DB JOIN)
  const orderRes = await ordersPool.query<{
    id: string;
    orderNumber: string;
    userId: string;
    subtotalPaise: number;
    discountPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
    addressSnapshot: Record<string, string>;
    createdAt: Date;
    paymentGateway: string | null;
    paymentStatus: string | null;
  }>(
    `SELECT
       o.id, o.order_number AS "orderNumber", o.user_id AS "userId",
       o.subtotal_paise AS "subtotalPaise", o.discount_paise AS "discountPaise",
       o.delivery_fee_paise AS "deliveryFeePaise", o.total_paise AS "totalPaise",
       o.address_snapshot AS "addressSnapshot", o.created_at AS "createdAt",
       p.gateway AS "paymentGateway", p.status AS "paymentStatus"
     FROM orders o
     LEFT JOIN payments p ON p.order_id = o.id
     WHERE o.id = $1
     LIMIT 1`,
    [orderId]
  );

  const order = orderRes.rows[0];
  if (!order) {
    console.warn(`[worker] Order ${orderId} not found for invoice pipeline`);
    return;
  }

  const itemsRes = await ordersPool.query<{
    variantId: string;
    sellerId: string;
    titleSnapshot: string;
    quantity: number;
    unitPricePaise: number;
  }>(
    `SELECT
       variant_id AS "variantId", seller_id AS "sellerId",
       title_snapshot AS "titleSnapshot", quantity, unit_price_paise AS "unitPricePaise"
     FROM order_items
     WHERE order_id = $1`,
    [orderId]
  );

  // 2. Identity DB lookup for Customer + Sellers
  const sellerIds = Array.from(new Set(itemsRes.rows.map((i) => i.sellerId)));
  const [userRes, sellersRes] = await Promise.all([
    identityPool.query<{ email: string; name: string | null }>(
      "SELECT email, name FROM users WHERE id = $1 LIMIT 1",
      [order.userId]
    ),
    sellerIds.length > 0
      ? identityPool.query<{ id: string; storeName: string; gstin: string | null }>(
          'SELECT id, store_name AS "storeName", gstin FROM sellers WHERE id = ANY($1::uuid[])',
          [sellerIds]
        )
      : Promise.resolve({
          rows: [] as Array<{ id: string; storeName: string; gstin: string | null }>,
        }),
  ]);

  const user = userRes.rows[0];
  if (!user) {
    console.warn(`[worker] Customer ${order.userId} not found in identity DB`);
    return;
  }

  const firstSeller = sellersRes.rows[0];
  const html = renderInvoiceHtml({
    orderNumber: order.orderNumber,
    orderDate: new Date(order.createdAt).toLocaleDateString("en-IN"),
    paymentGateway: order.paymentGateway ?? "COD",
    paymentStatus: order.paymentStatus ?? "PENDING",
    sellerName: firstSeller?.storeName ?? "Kart Seller",
    sellerGstin: firstSeller?.gstin ?? "29AAACR5055K1Z8",
    customerName: user.name ?? user.email,
    customerEmail: user.email,
    address: order.addressSnapshot ?? {},
    items: itemsRes.rows.map((i) => ({
      title: i.titleSnapshot,
      quantity: i.quantity,
      unitPricePaise: i.unitPricePaise,
    })),
    subtotalPaise: order.subtotalPaise,
    discountPaise: order.discountPaise,
    deliveryFeePaise: order.deliveryFeePaise,
    totalPaise: order.totalPaise,
  });

  // 3. Render PDF with Gotenberg & upload to SeaweedFS S3
  const pdfBuffer = await htmlToPdfViaGotenberg(html);
  const invoiceKey = `invoices/${order.orderNumber}.pdf`;
  await uploadPdfBuffer(invoiceKey, pdfBuffer);

  // 4. Persist invoiceKey in Orders DB
  await ordersPool.query("UPDATE orders SET invoice_key = $1, updated_at = NOW() WHERE id = $2", [
    invoiceKey,
    order.id,
  ]);

  // 5. Send Confirmation Email + PDF attachment to Mailpit
  await transporter.sendMail({
    from: `"Kart Orders" <${process.env.SMTP_FROM ?? "noreply@kart.local"}>`,
    to: user.email,
    subject: `Order Confirmed: #${order.orderNumber}`,
    text: `Hi ${order.addressSnapshot?.fullName ?? user.name ?? "Customer"}, your order #${order.orderNumber} is confirmed! Total: ₹${Math.round(order.totalPaise / 100)}. Your Tax Invoice is attached.`,
    attachments: [
      {
        filename: `Invoice-${order.orderNumber}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });

  // 6. Track ORDER_CONFIRMED in ClickHouse OLAP & Neo4j Purchase Graph
  await recordOrderGraphAndAnalytics(order.id, order.userId, itemsRes.rows);

  console.info(
    `[worker] Invoice (${invoiceKey}, ${pdfBuffer.length} bytes) uploaded & confirmation email sent for order=${order.orderNumber}`
  );
}
