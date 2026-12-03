import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { widgetTypeEnum } from "./enums.js";

export const pageWidgets = pgTable(
  "page_widgets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    pageSlug: varchar("page_slug", { length: 80 }).notNull().default("home"),
    position: integer("position").notNull().default(0),
    widgetType: widgetTypeEnum("widget_type").notNull(),
    title: varchar("title", { length: 160 }).notNull(),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    isActive: boolean("is_active").notNull().default(true),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
  },
  (table) => [index("page_widgets_slug_pos_idx").on(table.pageSlug, table.position)]
);

export const pincodeServiceability = pgTable("pincode_serviceability", {
  pincode: varchar("pincode", { length: 10 }).primaryKey(),
  city: varchar("city", { length: 100 }).notNull(),
  state: varchar("state", { length: 100 }).notNull(),
  deliveryDays: integer("delivery_days").notNull().default(3),
  codAvailable: boolean("cod_available").notNull().default(true),
});
