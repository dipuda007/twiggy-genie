import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { Diet, SecondConfirmationReason, VegType } from "../domain/guards";
import type { OrderStatus } from "../domain/lifecycle";

/**
 * Row level security is on for every table with no policies. The app connects as the table
 * owner, which bypasses it; Supabase's public REST roles are denied everything.
 */
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  /** Null for guests, who cannot log in again. */
  passwordHash: text("password_hash"),
  /** Made by /api/eval/token or the demo button. Lets us tell throwaway accounts from real ones. */
  isGuest: boolean("is_guest").notNull().default(false),
  createdAt: createdAt(),
}).enableRLS();

export const profiles = pgTable("profiles", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  diet: text("diet").$type<Diet>().notNull(),
  allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
  /** Default budget per order in rupees. Null means no budget set. */
  budget: integer("budget"),
  city: text("city").notNull(),
  area: text("area").notNull(),
  addressLine: text("address_line").notNull(),
  lat: doublePrecision("lat").notNull(),
  lng: doublePrecision("lng").notNull(),
}).enableRLS();

/** Apps that registered themselves to sign users in, such as Claude. Anyone can add one, so the name proves nothing. */
export const oauthClients = pgTable("oauth_clients", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** The only addresses that may receive a code for this app. */
  redirectUris: jsonb("redirect_uris").$type<string[]>().notNull(),
  createdAt: createdAt(),
}).enableRLS();

/** Handed to an app after the user pressed Allow. Deleted by the first attempt to use it. */
export const oauthCodes = pgTable("oauth_codes", {
  hash: text("hash").primaryKey(),
  clientId: text("client_id").notNull().references(() => oauthClients.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  /** SHA-256 of a secret that only the app knows (PKCE), so a stolen code is useless. */
  challenge: text("challenge").notNull(),
  /** The user's choice on the consent page. The token made from this code gets the same. */
  canOrder: boolean("can_order").notNull().default(false),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}).enableRLS();

/**
 * Web sessions and MCP bearer tokens. Only the SHA-256 of the secret is stored. An app that was
 * connected through OAuth has one row, and each refresh replaces both of its secrets.
 */
export const tokens = pgTable(
  "tokens",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"session" | "mcp">().notNull(),
    label: text("label").notNull(),
    hash: text("hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    /** False for an assistant that may search and fill the cart, but not place or cancel orders. */
    canOrder: boolean("can_order").notNull().default(true),
    /** This and the next three are only set for apps connected through OAuth. */
    clientId: text("client_id").references(() => oauthClients.id, { onDelete: "cascade" }),
    refreshHash: text("refresh_hash").unique(),
    refreshExpiresAt: timestamp("refresh_expires_at", { withTimezone: true }),
    /** The refresh token before the current one. If it shows up again, somebody copied it. */
    usedRefreshHash: text("used_refresh_hash"),
    createdAt: createdAt(),
  },
  (t) => [index("tokens_user_idx").on(t.userId)],
).enableRLS();

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    /** Raw third-party text. Never send this to a client without `safeDescription`. */
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: real("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (t) => [index("restaurants_city_idx").on(t.city)],
).enableRLS();

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    vegType: text("veg_type").$type<VegType>().notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: jsonb("allergens").$type<string[]>().notNull(),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: real("rating").notNull(),
  },
  (t) => [index("dishes_restaurant_idx").on(t.restaurantId)],
).enableRLS();

/** One open cart per user. `extra*` holds constraints stated in chat, on top of the profile. */
export const carts = pgTable("carts", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  extraDiet: text("extra_diet").$type<Diet>(),
  extraAllergens: jsonb("extra_allergens").$type<string[]>().notNull().default([]),
  extraMaxTotal: integer("extra_max_total"),
}).enableRLS();

export const cartItems = pgTable(
  "cart_items",
  {
    userId: text("user_id").notNull().references(() => carts.userId, { onDelete: "cascade" }),
    dishId: text("dish_id").notNull().references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.dishId] }), check("cart_items_qty", sql`${t.quantity} between 1 and 20`)],
).enableRLS();

export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").notNull().references(() => restaurants.id),
    status: text("status").$type<OrderStatus>().notNull(),
    total: integer("total").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    /** Copied from the profile when placed, so later profile edits do not rewrite history. */
    deliveryAddress: text("delivery_address").notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("orders_user_idx").on(t.userId, t.placedAt)],
).enableRLS();

export const orderItems = pgTable(
  "order_items",
  {
    orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    /** Who the dish is for in a group order. Empty for the user who placed the order. */
    friendName: text("friend_name").notNull().default(""),
    dishId: text("dish_id").notNull().references(() => dishes.id),
    name: text("name").notNull(),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.friendName, t.dishId] })],
).enableRLS();

export const orderEvents = pgTable(
  "order_events",
  {
    orderId: text("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
    status: text("status").$type<OrderStatus>().notNull(),
    at: timestamp("at", { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.status] })],
).enableRLS();

/**
 * A link that lets friends add their own dishes to the cart of `hostId`. It stays open until
 * the order is placed or the cart is cleared.
 */
export const groups = pgTable(
  "groups",
  {
    /** The unguessable part of the link. */
    code: text("code").primaryKey(),
    hostId: text("host_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: text("status").$type<"open" | "ordered" | "closed">().notNull().default("open"),
    orderId: text("order_id").references(() => orders.id),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("groups_one_open").on(t.hostId).where(sql`${t.status} = 'open'`)],
).enableRLS();

/** Friends need no account. A cookie holds their secret, and only its hash is stored. */
export const groupFriends = pgTable(
  "group_friends",
  {
    id: text("id").primaryKey(),
    groupCode: text("group_code").notNull().references(() => groups.code, { onDelete: "cascade" }),
    name: text("name").notNull(),
    diet: text("diet").$type<Diet>().notNull(),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    hash: text("hash").notNull().unique(),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Two people called Ravi could not tell their dishes apart on the bill.
  (t) => [uniqueIndex("group_friends_name").on(t.groupCode, sql`lower(${t.name})`)],
).enableRLS();

export const groupItems = pgTable(
  "group_items",
  {
    friendId: text("friend_id").notNull().references(() => groupFriends.id, { onDelete: "cascade" }),
    dishId: text("dish_id").notNull().references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.friendId, t.dishId] }), check("group_items_qty", sql`${t.quantity} between 1 and 20`)],
).enableRLS();

/**
 * Issued by preview_order and consumed by place_order. `fingerprint` ties an id to the
 * exact cart, prices and address the user saw.
 */
export const confirmations = pgTable(
  "confirmations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    /** 1 for the first yes, 2 for the repeat yes on large or over-budget orders. */
    step: integer("step").notNull().default(1),
    reasons: jsonb("reasons").$type<SecondConfirmationReason[]>().notNull().default([]),
    status: text("status").$type<"pending" | "used" | "superseded">().notNull().default("pending"),
    orderId: text("order_id").references(() => orders.id),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("confirmations_user_idx").on(t.userId),
    // The database itself refuses two live confirmations for one user.
    uniqueIndex("confirmations_one_pending").on(t.userId).where(sql`${t.status} = 'pending'`),
  ],
).enableRLS();

export const conversations = pgTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    /** Agent memory between turns; see src/server/agent. */
    state: jsonb("state").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("conversations_user_idx").on(t.userId, t.createdAt)],
).enableRLS();

export const messages = pgTable(
  "messages",
  {
    id: text("id").primaryKey(),
    conversationId: text("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    /** Tool calls made while writing this message, for the visible trace. */
    trace: jsonb("trace").$type<unknown[]>().notNull().default([]),
    /** What wrote an assistant message: a model name, or "rules". */
    engine: text("engine"),
    createdAt: createdAt(),
  },
  (t) => [index("messages_conversation_idx").on(t.conversationId, t.createdAt)],
).enableRLS();
