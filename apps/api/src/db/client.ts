import { drizzle } from "drizzle-orm/node-postgres";
import { identityPool, inventoryPool, ordersPool } from "../lib/clients.js";
import * as identitySchema from "./schema/identity.js";
import * as inventorySchema from "./schema/inventory.js";
import * as ordersSchema from "./schema/orders.js";

export const identityDb = drizzle(identityPool, { schema: identitySchema });
export const inventoryDb = drizzle(inventoryPool, { schema: inventorySchema });
export const ordersDb = drizzle(ordersPool, { schema: ordersSchema });
