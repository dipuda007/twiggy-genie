ALTER TABLE "oauth_codes" ADD COLUMN "can_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tokens" ADD COLUMN "can_order" boolean DEFAULT true NOT NULL;