import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "../../db/client.js";
import { oauthClients, sellers, userPasskeys, userSessions, users } from "../../db/schema/index.js";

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

  async listPasskeys(userId: string) {
    return db.query.userPasskeys.findMany({
      where: eq(userPasskeys.userId, userId),
      orderBy: [desc(userPasskeys.createdAt)],
    });
  },

  async listPasskeysByEmail(email: string) {
    const user = await this.findUserByEmail(email);
    if (!user) return [];
    return this.listPasskeys(user.id);
  },

  async findPasskeyByCredentialId(credentialId: string) {
    return db.query.userPasskeys.findFirst({
      where: eq(userPasskeys.credentialId, credentialId),
    });
  },

  async createPasskey(input: {
    userId: string;
    credentialId: string;
    publicKey: string;
    counter: number;
    deviceType: string;
    backedUp: boolean;
    transports: string[];
    friendlyName: string;
  }) {
    const [created] = await db.insert(userPasskeys).values(input).returning();
    return created!;
  },

  async updatePasskeyCounter(passkeyId: string, counter: number) {
    await db
      .update(userPasskeys)
      .set({ counter, lastUsedAt: new Date() })
      .where(eq(userPasskeys.id, passkeyId));
  },

  async deletePasskey(userId: string, passkeyId: string) {
    const [deleted] = await db
      .delete(userPasskeys)
      .where(and(eq(userPasskeys.id, passkeyId), eq(userPasskeys.userId, userId)))
      .returning();
    return deleted ?? null;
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
