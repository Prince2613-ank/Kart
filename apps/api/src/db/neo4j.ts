import neo4j from "neo4j-driver";
import { env } from "../config/env.js";

export const neo4jDriver = neo4j.driver(
  env.NEO4J_URI,
  neo4j.auth.basic(env.NEO4J_USER, env.NEO4J_PASSWORD),
  { maxConnectionPoolSize: 20, connectionTimeout: 3000 }
);

let constraintsInitialized = false;

export async function ensureNeo4jSchema(): Promise<void> {
  if (constraintsInitialized) return;
  const session = neo4jDriver.session();
  try {
    await session.run(
      "CREATE CONSTRAINT user_id_unique IF NOT EXISTS FOR (u:User) REQUIRE u.id IS UNIQUE"
    );
    await session.run(
      "CREATE CONSTRAINT product_id_unique IF NOT EXISTS FOR (p:Product) REQUIRE p.id IS UNIQUE"
    );
    await session.run(
      "CREATE CONSTRAINT device_id_unique IF NOT EXISTS FOR (d:Device) REQUIRE d.id IS UNIQUE"
    );
    constraintsInitialized = true;
  } catch {
    // Non-fatal in unit test / degraded startup
  } finally {
    await session.close();
  }
}

export async function recordProductViewGraph(userId: string | undefined, productId: string) {
  if (!userId) return;
  const session = neo4jDriver.session();
  try {
    await ensureNeo4jSchema();
    await session.run(
      `
      MERGE (u:User {id: $userId})
      MERGE (p:Product {id: $productId})
      MERGE (u)-[r:VIEWED]->(p)
      SET r.lastViewedAt = datetime(), r.weight = coalesce(r.weight, 0) + 1
      `,
      { userId, productId }
    );
  } catch {
    // Graph writes must never block storefront reads
  } finally {
    await session.close();
  }
}

export async function recordDeviceLoginGraph(userId: string, deviceId: string, ip: string | null) {
  const session = neo4jDriver.session();
  try {
    await ensureNeo4jSchema();
    await session.run(
      `
      MERGE (u:User {id: $userId})
      MERGE (d:Device {id: $deviceId})
      MERGE (u)-[r:LOGGED_IN_FROM]->(d)
      SET r.lastIp = $ip, r.lastSeenAt = datetime()
      `,
      { userId, deviceId, ip: ip ?? "unknown" }
    );
  } catch {
    // Non-blocking risk enrichment
  } finally {
    await session.close();
  }
}

export async function recordPurchaseGraph(userId: string, orderId: string, productIds: string[]) {
  if (productIds.length === 0) return;
  const session = neo4jDriver.session();
  try {
    await ensureNeo4jSchema();
    await session.run(
      `
      MERGE (u:User {id: $userId})
      MERGE (o:Order {id: $orderId})
      MERGE (u)-[:PLACED]->(o)
      WITH u, o
      UNWIND $productIds AS pid
      MERGE (p:Product {id: pid})
      MERGE (u)-[b:BOUGHT]->(p)
      SET b.lastBoughtAt = datetime(), b.count = coalesce(b.count, 0) + 1
      MERGE (o)-[:CONTAINS]->(p)
      `,
      { userId, orderId, productIds }
    );
  } catch {
    // Non-blocking graph write
  } finally {
    await session.close();
  }
}

/**
 * Collaborative filtering via Neo4j Cypher: finds products co-bought or co-viewed by users
 * who interacted with the target product.
 */
export async function getGraphRecommendedProductIds(
  productId: string,
  limit = 4
): Promise<string[]> {
  const session = neo4jDriver.session();
  try {
    const res = await session.run(
      `
      MATCH (p:Product {id: $productId})<-[r1:BOUGHT|VIEWED]-(u:User)-[r2:BOUGHT|VIEWED]->(rec:Product)
      WHERE rec.id <> $productId
      RETURN rec.id AS id,
             sum(CASE WHEN type(r2) = 'BOUGHT' THEN 3 ELSE 1 END) AS score
      ORDER BY score DESC
      LIMIT $limit
      `,
      { productId, limit: neo4j.int(limit) }
    );
    return res.records.map((r) => String(r.get("id")));
  } catch {
    return [];
  } finally {
    await session.close();
  }
}
