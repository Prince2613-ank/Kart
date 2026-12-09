import {
  context,
  propagation,
  SpanKind,
  SpanStatusCode,
  trace,
  type Span,
} from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";
import type { FastifyInstance } from "fastify";
import { env } from "../../config/env.js";

const tracer = trace.getTracer("@kart/api");
let sdk: NodeSDK | null = null;

declare module "fastify" {
  interface FastifyRequest {
    otelSpan?: Span;
  }
}

export function startApiTracing(): void {
  if (env.NODE_ENV === "test" || sdk) return;

  const exporter = new OTLPTraceExporter({
    url: env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT,
  });

  sdk = new NodeSDK({
    serviceName: "kart-api",
    resource: resourceFromAttributes({
      "service.instance.id": process.env.HOSTNAME ?? `api-${env.API_PORT}`,
    }),
    traceExporter: exporter,
  });

  sdk.start();
}

export async function shutdownApiTracing(): Promise<void> {
  if (!sdk) return;
  await sdk.shutdown().catch(() => undefined);
  sdk = null;
}

export function registerTracingHooks(app: FastifyInstance): void {
  if (env.NODE_ENV === "test") return;

  app.addHook("onRequest", (req, reply, done) => {
    const parentContext = propagation.extract(context.active(), req.headers);
    const routeName = req.routeOptions?.url ?? req.url.split("?")[0] ?? "/";

    const span = tracer.startSpan(
      `${req.method} ${routeName}`,
      {
        kind: SpanKind.SERVER,
        attributes: {
          "http.request.method": req.method,
          "url.path": req.url,
          "kart.request_id": req.id,
          "server.instance": process.env.HOSTNAME ?? `api-${env.API_PORT}`,
        },
      },
      parentContext
    );

    req.otelSpan = span;
    const spanContext = trace.setSpan(parentContext, span);
    reply.header("x-trace-id", span.spanContext().traceId);

    context.with(spanContext, done);
  });

  app.addHook("onError", (req, _reply, error, done) => {
    if (req.otelSpan) {
      req.otelSpan.recordException(error);
      req.otelSpan.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
    }
    done();
  });

  app.addHook("onResponse", (req, reply, done) => {
    if (req.otelSpan) {
      const routeTemplate = req.routeOptions?.url;
      if (routeTemplate) {
        req.otelSpan.updateName(`${req.method} ${routeTemplate}`);
        req.otelSpan.setAttribute("http.route", routeTemplate);
      }
      req.otelSpan.setAttribute("http.response.status_code", reply.statusCode);
      if (reply.statusCode >= 500) {
        req.otelSpan.setStatus({ code: SpanStatusCode.ERROR });
      }
      req.otelSpan.end();
    }
    done();
  });
}
