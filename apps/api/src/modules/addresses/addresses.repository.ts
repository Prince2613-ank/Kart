import type { CreateAddressRequest } from "@kart/shared";
import { and, desc, eq } from "drizzle-orm";
import { identityDb as db } from "../../db/client.js";
import { addresses } from "../../db/schema/identity.js";

export const addressesRepository = {
  async listByUserId(userId: string) {
    return db
      .select()
      .from(addresses)
      .where(eq(addresses.userId, userId))
      .orderBy(desc(addresses.isDefault), desc(addresses.createdAt));
  },

  async findByIdAndUser(id: string, userId: string) {
    return db.query.addresses.findFirst({
      where: and(eq(addresses.id, id), eq(addresses.userId, userId)),
    });
  },

  async create(userId: string, input: CreateAddressRequest) {
    return db.transaction(async (tx) => {
      if (input.isDefault) {
        await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
      }

      const [created] = await tx
        .insert(addresses)
        .values({
          userId,
          fullName: input.fullName,
          phone: input.phone,
          pincode: input.pincode,
          line1: input.line1,
          line2: input.line2 ?? null,
          city: input.city,
          state: input.state,
          addressType: input.addressType,
          isDefault: input.isDefault,
        })
        .returning();

      return created!;
    });
  },

  async setDefault(id: string, userId: string) {
    return db.transaction(async (tx) => {
      const target = await tx.query.addresses.findFirst({
        where: and(eq(addresses.id, id), eq(addresses.userId, userId)),
      });
      if (!target) return null;

      await tx.update(addresses).set({ isDefault: false }).where(eq(addresses.userId, userId));
      const [updated] = await tx
        .update(addresses)
        .set({ isDefault: true })
        .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
        .returning();
      return updated ?? null;
    });
  },

  async remove(id: string, userId: string) {
    const [deleted] = await db
      .delete(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.userId, userId)))
      .returning();
    return deleted ?? null;
  },
};
