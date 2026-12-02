import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { AppError } from "../errors/AppError.js";

export function globalErrorHandler(
  error: FastifyError | Error,
  req: FastifyRequest,
  reply: FastifyReply
) {
  if (error instanceof ZodError) {
    return reply.code(400).send({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: error.flatten().fieldErrors,
        requestId: req.id,
      },
    });
  }

  if (error instanceof AppError) {
    return reply.code(error.statusCode).send({
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
        requestId: req.id,
      },
    });
  }

  const fastifyErr = error as FastifyError;
  if (typeof fastifyErr.statusCode === "number" && fastifyErr.statusCode < 500) {
    return reply.code(fastifyErr.statusCode).send({
      error: {
        code: fastifyErr.code ?? "REQUEST_ERROR",
        message: fastifyErr.message,
        requestId: req.id,
      },
    });
  }

  req.log.error({ err: error, requestId: req.id }, "Unhandled server error");

  return reply.code(500).send({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred",
      requestId: req.id,
    },
  });
}
