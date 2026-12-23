CREATE TABLE "group_friends" (
	"id" text PRIMARY KEY NOT NULL,
	"group_code" text NOT NULL,
	"name" text NOT NULL,
	"diet" text NOT NULL,
	"allergens" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"hash" text NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_friends_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
ALTER TABLE "group_friends" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "group_items" (
	"friend_id" text NOT NULL,
	"dish_id" text NOT NULL,
	"quantity" integer NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_items_friend_id_dish_id_pk" PRIMARY KEY("friend_id","dish_id"),
	CONSTRAINT "group_items_qty" CHECK ("group_items"."quantity" between 1 and 20)
);
--> statement-breakpoint
ALTER TABLE "group_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "groups" (
	"code" text PRIMARY KEY NOT NULL,
	"host_id" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"order_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "order_items" DROP CONSTRAINT "order_items_order_id_dish_id_pk";--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "friend_name" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_friend_name_dish_id_pk" PRIMARY KEY("order_id","friend_name","dish_id");--> statement-breakpoint
ALTER TABLE "group_friends" ADD CONSTRAINT "group_friends_group_code_groups_code_fk" FOREIGN KEY ("group_code") REFERENCES "public"."groups"("code") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_items" ADD CONSTRAINT "group_items_friend_id_group_friends_id_fk" FOREIGN KEY ("friend_id") REFERENCES "public"."group_friends"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_items" ADD CONSTRAINT "group_items_dish_id_dishes_id_fk" FOREIGN KEY ("dish_id") REFERENCES "public"."dishes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_host_id_users_id_fk" FOREIGN KEY ("host_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "group_friends_name" ON "group_friends" USING btree ("group_code",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "groups_one_open" ON "groups" USING btree ("host_id") WHERE "groups"."status" = 'open';