import { CreateAddressRequestSchema } from "@kart/shared";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AppError } from "../../common/errors/AppError.js";
import { verifyJwt } from "../../common/middleware/authGuard.js";
import { addressesRepository } from "./addresses.repository.js";

const AddressIdParamSchema = z.object({
  id: z.string().uuid(),
});

export async function addressesRoutes(app: FastifyInstance) {
  app.get("/api/v1/addresses", { preHandler: verifyJwt }, async (req) => {
    const list = await addressesRepository.listByUserId(req.authUser!.id);
    return { addresses: list };
  });

  app.post("/api/v1/addresses", { preHandler: verifyJwt }, async (req, reply) => {
    const body = CreateAddressRequestSchema.parse(req.body);
    const created = await addressesRepository.create(req.authUser!.id, body);
    return reply.code(201).send({ address: created });
  });

  app.patch("/api/v1/addresses/:id/default", { preHandler: verifyJwt }, async (req) => {
    const { id } = AddressIdParamSchema.parse(req.params);
    const updated = await addressesRepository.setDefault(id, req.authUser!.id);
    if (!updated) {
      throw AppError.notFound("Address not found");
    }
    return { address: updated };
  });

  app.delete("/api/v1/addresses/:id", { preHandler: verifyJwt }, async (req) => {
    const { id } = AddressIdParamSchema.parse(req.params);
    const deleted = await addressesRepository.remove(id, req.authUser!.id);
    if (!deleted) {
      throw AppError.notFound("Address not found");
    }
    return { deletedId: deleted.id };
  });
}
