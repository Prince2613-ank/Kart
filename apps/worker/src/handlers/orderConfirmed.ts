import nodemailer from "nodemailer";
import { Pool } from "pg";
import { uploadPdfBuffer } from "../lib/s3.js";
import { renderInvoiceHtml } from "../templates/invoice.html.js";

const pgPool = new Pool({
  connectionString:
    process.env.DATABASE_URL ?? "postgresql://kart:kart_dev_pass@localhost:5433/kart_db",
});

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

export async function handleOrderConfirmed(orderId: string): Promise<void> {
  const orderRes = await pgPool.query<{
    id: string;
    orderNumber: string;
    subtotalPaise: number;
    discountPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
    addressSnapshot: Record<string, string>;
    createdAt: Date;
    userEmail: string;
    userName: string | null;
    paymentGateway: string | null;
    paymentStatus: string | null;
  }>(
    `SELECT
       o.id, o.order_number AS "orderNumber", o.subtotal_paise AS "subtotalPaise",
       o.discount_paise AS "discountPaise", o.delivery_fee_paise AS "deliveryFeePaise",
       o.total_paise AS "totalPaise", o.address_snapshot AS "addressSnapshot",
       o.created_at AS "createdAt", u.email AS "userEmail", u.name AS "userName",
       p.gateway AS "paymentGateway", p.status AS "paymentStatus"
     FROM orders o
     JOIN users u ON o.user_id = u.id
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

  const itemsRes = await pgPool.query<{
    titleSnapshot: string;
    quantity: number;
    unitPricePaise: number;
    sellerName: string;
    sellerGstin: string | null;
  }>(
    `SELECT
       oi.title_snapshot AS "titleSnapshot", oi.quantity, oi.unit_price_paise AS "unitPricePaise",
       s.store_name AS "sellerName", s.gstin AS "sellerGstin"
     FROM order_items oi
     JOIN sellers s ON oi.seller_id = s.id
     WHERE oi.order_id = $1`,
    [orderId]
  );

  const firstSeller = itemsRes.rows[0];
  const html = renderInvoiceHtml({
    orderNumber: order.orderNumber,
    orderDate: new Date(order.createdAt).toLocaleDateString("en-IN"),
    paymentGateway: order.paymentGateway ?? "COD",
    paymentStatus: order.paymentStatus ?? "PENDING",
    sellerName: firstSeller?.sellerName ?? "Kart Seller",
    sellerGstin: firstSeller?.sellerGstin ?? "29AAACR5055K1Z8",
    customerName: order.userName ?? order.userEmail,
    customerEmail: order.userEmail,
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

  // 1. Render PDF with Gotenberg
  const pdfBuffer = await htmlToPdfViaGotenberg(html);

  // 2. Upload private PDF to SeaweedFS
  const invoiceKey = `invoices/${order.orderNumber}.pdf`;
  await uploadPdfBuffer(invoiceKey, pdfBuffer);

  // 3. Save invoiceKey in PostgreSQL
  await pgPool.query("UPDATE orders SET invoice_key = $1, updated_at = NOW() WHERE id = $2", [
    invoiceKey,
    order.id,
  ]);

  // 4. Send Confirmation Email + PDF attachment to Mailpit
  await transporter.sendMail({
    from: `"Kart Orders" <${process.env.SMTP_FROM ?? "noreply@kart.local"}>`,
    to: order.userEmail,
    subject: `Order Confirmed: #${order.orderNumber}`,
    text: `Hi ${order.addressSnapshot?.fullName ?? order.userName ?? "Customer"}, your order #${order.orderNumber} is confirmed! Total: ₹${Math.round(order.totalPaise / 100)}. Your Tax Invoice is attached.`,
    attachments: [
      {
        filename: `Invoice-${order.orderNumber}.pdf`,
        content: pdfBuffer,
        contentType: "application/pdf",
      },
    ],
  });

  console.info(
    `[worker] Invoice (${invoiceKey}, ${pdfBuffer.length} bytes) uploaded & confirmation email sent for order=${order.orderNumber}`
  );
}
