import { describe, expect, it } from "vitest";
import { computeWebhookSignature, verifyWebhookSignature } from "./payments.service.js";

describe("payments HMAC-SHA256 webhook verification", () => {
  it("computes deterministic 64-char hex HMAC signatures and verifies valid payloads", () => {
    const rawPayload = JSON.stringify({
      paymentId: "11111111-1111-4111-8111-111111111111",
      gatewayPaymentId: "gw_pay_001",
      status: "SUCCESS",
    });

    const sig = computeWebhookSignature(rawPayload);
    expect(sig).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyWebhookSignature(rawPayload, sig)).toBe(true);
    expect(verifyWebhookSignature(rawPayload, `  ${sig}  `)).toBe(true);
  });

  it("rejects missing, tampered, or length-mismatched webhook signatures", () => {
    const rawPayload = JSON.stringify({ paymentId: "pay-1", status: "SUCCESS" });
    const sig = computeWebhookSignature(rawPayload);

    expect(verifyWebhookSignature(rawPayload, undefined)).toBe(false);
    expect(verifyWebhookSignature(rawPayload, "")).toBe(false);
    expect(verifyWebhookSignature(rawPayload, "short")).toBe(false);

    const flipped = `${sig[0] === "a" ? "b" : "a"}${sig.slice(1)}`;
    expect(verifyWebhookSignature(rawPayload, flipped)).toBe(false);

    const tamperedBody = JSON.stringify({ paymentId: "pay-1", status: "FAILED" });
    expect(verifyWebhookSignature(tamperedBody, sig)).toBe(false);
  });
});
