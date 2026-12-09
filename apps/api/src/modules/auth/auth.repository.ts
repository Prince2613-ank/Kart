import { and, desc, eq, isNull } from "drizzle-orm";
import { identityDb as db } from "../../db/client.js";
import { oauthClients, sellers, userSessions, users } from "../../db/schema/identity.js";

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

  async createUserWithPassword(email: string, name: string, passwordHash: string) {
    const [created] = await db
      .insert(users)
      .values({
        email,
        name,
        passwordHash,
        role: "CUSTOMER",
      })
      .returning();
    return created!;
  },

  async updateUserPasswordHash(userId: string, passwordHash: string, name?: string) {
    const [updated] = await db
      .update(users)
      .set({
        passwordHash,
        ...(name ? { name } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();
    return updated ?? null;
  },

  async createSession(input: {
    id: string;
    userId: string;
    deviceId: string;
    deviceLabel: string;
    ipAddress: string | null;
    userAgent: string | null;
    refreshJti: string;
    accessJti: string;
  }) {
    const [created] = await db
      .insert(userSessions)
      .values({
        id: input.id,
        userId: input.userId,
        deviceId: input.deviceId,
        deviceLabel: input.deviceLabel,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        refreshJti: input.refreshJti,
        accessJti: input.accessJti,
      })
      .returning();
    return created!;
  },

  async listActiveSessions(userId: string) {
    return db.query.userSessions.findMany({
      where: and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)),
      orderBy: [desc(userSessions.lastSeenAt)],
    });
  },

  async findSessionByRefreshJti(refreshJti: string) {
    return db.query.userSessions.findFirst({
      where: and(eq(userSessions.refreshJti, refreshJti), isNull(userSessions.revokedAt)),
    });
  },

  async rotateSessionTokens(sessionId: string, refreshJti: string, accessJti: string) {
    const [updated] = await db
      .update(userSessions)
      .set({
        refreshJti,
        accessJti,
        lastSeenAt: new Date(),
      })
      .where(and(eq(userSessions.id, sessionId), isNull(userSessions.revokedAt)))
      .returning();
    return updated ?? null;
  },

  async revokeSession(userId: string, sessionId: string) {
    const [revoked] = await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(userSessions.id, sessionId),
          eq(userSessions.userId, userId),
          isNull(userSessions.revokedAt)
        )
      )
      .returning();
    return revoked ?? null;
  },

  async revokeSessionByRefreshJti(refreshJti: string) {
    const [revoked] = await db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.refreshJti, refreshJti), isNull(userSessions.revokedAt)))
      .returning();
    return revoked ?? null;
  },

  async revokeAllUserSessions(userId: string) {
    return db
      .update(userSessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
      .returning();
  },

  async findSellerByUserId(userId: string) {
    return db.query.sellers.findFirst({
      where: eq(sellers.userId, userId),
    });
  },

  async listOAuthClients(sellerId: string) {
    return db.query.oauthClients.findMany({
      where: eq(oauthClients.sellerId, sellerId),
      orderBy: [desc(oauthClients.createdAt)],
    });
  },

  async createOAuthClient(input: {
    sellerId: string;
    userId: string;
    name: string;
    clientId: string;
    clientSecretHash: string;
    scopes: string[];
  }) {
    const [created] = await db.insert(oauthClients).values(input).returning();
    return created!;
  },

  async findOAuthClientByClientId(clientId: string) {
    return db.query.oauthClients.findFirst({
      where: eq(oauthClients.clientId, clientId),
    });
  },

  async touchOAuthClient(id: string) {
    await db.update(oauthClients).set({ lastUsedAt: new Date() }).where(eq(oauthClients.id, id));
  },

  async revokeOAuthClient(sellerId: string, clientRowId: string) {
    const [updated] = await db
      .update(oauthClients)
      .set({ isActive: false })
      .where(and(eq(oauthClients.id, clientRowId), eq(oauthClients.sellerId, sellerId)))
      .returning();
    return updated ?? null;
  },
};
