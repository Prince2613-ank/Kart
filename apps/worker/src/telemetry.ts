import {
  context,
  propagation,
  ROOT_CONTEXT,
  SpanKind,
  SpanStatusCode,
  trace,
} from "@opentelemetry/api";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";

const tracer = trace.getTracer("@kart/worker");
let sdk: NodeSDK | null = null;

export function startWorkerTracing(): void {
  if (process.env.NODE_ENV === "test" || sdk) return;

  const endpoint =
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ?? "http://localhost:4318/v1/traces";

  sdk = new NodeSDK({
    serviceName: "kart-worker",
    resource: resourceFromAttributes({
      "service.instance.id": process.env.HOSTNAME ?? "worker-1",
    }),
    traceExporter: new OTLPTraceExporter({ url: endpoint }),
  });

  sdk.start();
}

export async function shutdownWorkerTracing(): Promise<void> {
  if (!sdk) return;
  await sdk.shutdown().catch(() => undefined);
  sdk = null;
}

export async function runWithJobSpan<T>(
  jobId: string | undefined,
  jobType: string,
  traceparent: string | undefined,
  fn: () => Promise<T>
): Promise<T> {
  const parentCtx = traceparent
    ? propagation.extract(ROOT_CONTEXT, { traceparent })
    : context.active();

  return tracer.startActiveSpan(
    `bullmq.process ${jobType}`,
    {
      kind: SpanKind.CONSUMER,
      attributes: {
        "messaging.system": "bullmq",
        "messaging.operation": "process",
        "kart.job.type": jobType,
        "kart.job.id": jobId ?? "unknown",
      },
    },
    parentCtx,
    async (span) => {
      try {
        return await fn();
      } catch (err) {
        if (err instanceof Error) {
          span.recordException(err);
          span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
        }
        throw err;
      } finally {
        span.end();
      }
    }
  );
}
