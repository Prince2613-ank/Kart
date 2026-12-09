CREATE TABLE "inventory" (
	"variant_id" uuid PRIMARY KEY NOT NULL,
	"available_qty" integer DEFAULT 0 NOT NULL,
	"reserved_qty" integer DEFAULT 0 NOT NULL,
	"warehouse_pincode" varchar(10) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inventory_available_non_negative" CHECK ("inventory"."available_qty" >= 0),
	CONSTRAINT "inventory_reserved_non_negative" CHECK ("inventory"."reserved_qty" >= 0)
);
--> statement-breakpoint
CREATE TABLE "pincode_serviceability" (
	"pincode" varchar(10) PRIMARY KEY NOT NULL,
	"city" varchar(100) NOT NULL,
	"state" varchar(100) NOT NULL,
	"delivery_days" integer DEFAULT 3 NOT NULL,
	"cod_available" boolean DEFAULT true NOT NULL
);
