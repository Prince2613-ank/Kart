import crypto from "node:crypto";
import { PaymentWebhookPayloadSchema } from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AppError } from "../../common/errors/AppError.js";
import {
  computeWebhookSignature,
  paymentsService,
  verifyWebhookSignature,
} from "./payments.service.js";

const PaymentIdParamSchema = z.object({
  paymentId: z.string().uuid(),
});

const SimulateBodySchema = z.object({
  outcome: z.enum(["SUCCESS", "FAILED"]),
  gatewayPaymentId: z.string().trim().min(3).max(80).optional(),
});

export async function paymentsRoutes(app: FastifyInstance) {
  app.post("/api/v1/payments/webhook", async (req, reply) => {
    const signature = req.headers["x-kart-signature"];
    const sigStr = typeof signature === "string" ? signature : undefined;
    const rawJson = JSON.stringify(req.body ?? {});

    if (!verifyWebhookSignature(rawJson, sigStr)) {
      throw AppError.unauthorized("Invalid or missing x-kart-signature");
    }

    const payload = PaymentWebhookPayloadSchema.parse(req.body);
    const res = await paymentsService.processWebhook(
      payload,
      (req.body ?? {}) as Record<string, unknown>
    );
    return reply.code(200).send(res);
  });

  // Free Local Mock Payment Gateway Endpoints
  app.get("/api/v1/mock-gateway/payments/:paymentId", async (req) => {
    const { paymentId } = PaymentIdParamSchema.parse(req.params);
    return paymentsService.getMockPaymentInfo(paymentId);
  });

  app.post("/api/v1/mock-gateway/payments/:paymentId/simulate", async (req, reply) => {
    const { paymentId } = PaymentIdParamSchema.parse(req.params);
    const { outcome, gatewayPaymentId } = SimulateBodySchema.parse(req.body);

    const info = await paymentsService.getMockPaymentInfo(paymentId);
    const webhookPayload = {
      paymentId: info.paymentId,
      gatewayOrderId: info.gatewayOrderId,
      gatewayPaymentId: gatewayPaymentId ?? `mock_pay_${crypto.randomUUID().slice(0, 12)}`,
      status: outcome,
      amountPaise: info.amountPaise,
    };

    const signature = computeWebhookSignature(JSON.stringify(webhookPayload));
    const result = await paymentsService.processWebhook(webhookPayload, {
      ...webhookPayload,
      simulated: true,
      signature,
    });

    return reply.code(200).send(result);
  });
}
