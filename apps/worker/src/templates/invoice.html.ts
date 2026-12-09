function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export interface InvoiceTemplateInput {
  orderNumber: string;
  orderDate: string;
  paymentGateway: string;
  paymentStatus: string;
  sellerName: string;
  sellerGstin: string;
  customerName: string;
  customerEmail: string;
  address: Record<string, string>;
  items: Array<{
    title: string;
    quantity: number;
    unitPricePaise: number;
  }>;
  subtotalPaise: number;
  discountPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
}

export function renderInvoiceHtml(data: InvoiceTemplateInput): string {
  const rowsHtml = data.items
    .map((item, idx) => {
      const lineTotal = item.unitPricePaise * item.quantity;
      const taxable = Math.round(lineTotal / 1.18);
      const gst = lineTotal - taxable;
      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${esc(item.title)}</td>
          <td class="num">${item.quantity}</td>
          <td class="num">${formatInr(taxable)}</td>
          <td class="num">${formatInr(gst)}</td>
          <td class="num">${formatInr(lineTotal)}</td>
        </tr>
      `;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: A4; margin: 16mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #212121; font-size: 12px; margin: 0; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #2874F0; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { font-size: 24px; font-weight: bold; font-style: italic; color: #2874F0; }
    .doc-title { text-align: right; }
    .doc-title h1 { margin: 0; font-size: 16px; text-transform: uppercase; }
    .grid { display: flex; gap: 24px; margin-bottom: 18px; }
    .box { flex: 1; border: 1px solid #e0e0e0; padding: 10px; border-radius: 3px; }
    .box h3 { margin: 0 0 6px; font-size: 11px; text-transform: uppercase; color: #666; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th { background: #F1F3F6; text-align: left; padding: 8px; border-bottom: 1px solid #d0d0d0; font-size: 11px; }
    td { padding: 8px; border-bottom: 1px solid #eeeeee; }
    .num { text-align: right; white-space: nowrap; }
    .totals { width: 280px; margin-left: auto; margin-top: 16px; }
    .totals td { border: none; padding: 4px 6px; }
    .grand { font-weight: bold; font-size: 14px; border-top: 1px solid #212121 !important; padding-top: 8px !important; }
    .footer { margin-top: 28px; font-size: 10px; color: #757575; border-top: 1px solid #eee; padding-top: 8px; text-align: center; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">Kart</div>
      <div>Tax Invoice / Bill of Supply</div>
    </div>
    <div class="doc-title">
      <h1>Invoice</h1>
      <div>Order #: <strong>${esc(data.orderNumber)}</strong></div>
      <div>Date: ${esc(data.orderDate)}</div>
    </div>
  </div>

  <div class="grid">
    <div class="box">
      <h3>Sold By</h3>
      <strong>${esc(data.sellerName)}</strong><br/>
      GSTIN: ${esc(data.sellerGstin)}<br/>
      Payment: ${esc(data.paymentGateway)} (${esc(data.paymentStatus)})
    </div>
    <div class="box">
      <h3>Shipping &amp; Billing Address</h3>
      <strong>${esc(data.address.fullName ?? data.customerName)}</strong><br/>
      ${esc(data.address.line1 ?? "")}<br/>
      ${esc(data.address.city ?? "")}, ${esc(data.address.state ?? "")} - ${esc(data.address.pincode ?? "")}<br/>
      Phone: ${esc(data.address.phone ?? "")} | ${esc(data.customerEmail)}
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Product Description</th>
        <th class="num">Qty</th>
        <th class="num">Taxable Value</th>
        <th class="num">GST (18%)</th>
        <th class="num">Total</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <table class="totals">
    <tr><td>MRP Subtotal</td><td class="num">${formatInr(data.subtotalPaise)}</td></tr>
    <tr><td>Product Discount</td><td class="num">- ${formatInr(data.discountPaise)}</td></tr>
    <tr><td>Delivery Fee</td><td class="num">${data.deliveryFeePaise === 0 ? "FREE" : formatInr(data.deliveryFeePaise)}</td></tr>
    <tr><td class="grand">Grand Total</td><td class="num grand">${formatInr(data.totalPaise)}</td></tr>
  </table>

  <div class="footer">
    This is a computer-generated invoice and does not require a physical signature. Generated via Gotenberg &amp; stored securely in SeaweedFS.
  </div>
</body>
</html>`;
}
