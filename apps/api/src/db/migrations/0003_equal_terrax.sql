DROP TABLE "user_passkeys" CASCADE;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "password_hash" varchar(256);