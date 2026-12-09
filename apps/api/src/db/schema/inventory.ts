import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

export const inventory = pgTable(
  "inventory",
  {
    // Opaque variant reference to MongoDB kart_catalog.product_variants (Database-per-Service)
    variantId: uuid("variant_id").primaryKey(),
    availableQty: integer("available_qty").notNull().default(0),
    reservedQty: integer("reserved_qty").notNull().default(0),
    warehousePincode: varchar("warehouse_pincode", { length: 10 }).notNull(),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("inventory_available_non_negative", sql`${table.availableQty} >= 0`),
    check("inventory_reserved_non_negative", sql`${table.reservedQty} >= 0`),
  ]
);

export const pincodeServiceability = pgTable("pincode_serviceability", {
  pincode: varchar("pincode", { length: 10 }).primaryKey(),
  city: varchar("city", { length: 100 }).notNull(),
  state: varchar("state", { length: 100 }).notNull(),
  deliveryDays: integer("delivery_days").notNull().default(3),
  codAvailable: boolean("cod_available").notNull().default(true),
});
