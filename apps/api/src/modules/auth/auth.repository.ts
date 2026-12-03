import { eq } from "drizzle-orm";
import { db } from "../../db/client.js";
import { users } from "../../db/schema/index.js";

export const authRepository = {
  async findUserByEmail(email: string) {
    return db.query.users.findFirst({
      where: eq(users.email, email),
    });
  },

  async findUserById(id: string) {
    return db.query.users.findFirst({
      where: eq(users.id, id),
    });
  },

  async upsertUserByEmail(email: string, name?: string) {
    const existing = await this.findUserByEmail(email);
    if (existing) {
      if (name && !existing.name) {
        const [updated] = await db
          .update(users)
          .set({ name, updatedAt: new Date() })
          .where(eq(users.id, existing.id))
          .returning();
        return updated ?? existing;
      }
      return existing;
    }

    const [created] = await db
      .insert(users)
      .values({
        email,
        name: name ?? null,
        role: "CUSTOMER",
      })
      .returning();

    return created!;
  },
};
