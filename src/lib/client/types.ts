import type { ChatMessage, PendingConfirmation } from "@/server/agent/events";
import type { Diet } from "@/server/domain/guards";

export type Profile = {
  diet: Diet;
  allergens: string[];
  budget: number | null;
  city: string;
  area: string;
  address_line: string;
};

export type Me = { user: { id: string; name: string; email: string }; profile: Profile };

export type ChatHistory = {
  conversation_id: string | null;
  messages: ChatMessage[];
  pending_confirmation: PendingConfirmation | null;
  engine: string;
};

export type AccessToken = { id: string; label: string; created_at: string; expires_at: string };

/** Returned once, when the token is created. The server keeps only a hash. */
export type NewAccessToken = { id: string; label: string; token: string; expires_at: string };
