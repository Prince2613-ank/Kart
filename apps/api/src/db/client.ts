import { drizzle } from "drizzle-orm/node-postgres";
import { pgPool } from "../lib/clients.js";
import * as schema from "./schema/index.js";

export const db = drizzle(pgPool, { schema });
export type Database = typeof db;
