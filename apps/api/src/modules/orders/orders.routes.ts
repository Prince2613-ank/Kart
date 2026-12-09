import { and, desc, eq } from "drizzle-orm";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { AppError } from "../../common/errors/AppError.js";
import { verifyJwt } from "../../common/middleware/authGuard.js";
import { db } from "../../db/client.js";
import { orderItems, orders, payments } from "../../db/schema/index.js";

const OrderIdParamSchema = z.object({
  id: z.string().uuid(),
});

export async function ordersRoutes(app: FastifyInstance) {
  app.get("/api/v1/orders", { preHandler: verifyJwt }, async (req) => {
    const list = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, req.authUser!.id))
      .orderBy(desc(orders.createdAt));

    return { orders: list };
  });

  app.get("/api/v1/orders/:id", { preHandler: verifyJwt }, async (req) => {
    const { id } = OrderIdParamSchema.parse(req.params);
    const order = await db.query.orders.findFirst({
      where: and(eq(orders.id, id), eq(orders.userId, req.authUser!.id)),
    });

    if (!order) {
      throw AppError.notFound("Order not found");
    }

    const [items, payment] = await Promise.all([
      db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      db.query.payments.findFirst({ where: eq(payments.orderId, order.id) }),
    ]);

    return { order, items, payment };
  });
}
