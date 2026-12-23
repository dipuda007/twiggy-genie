"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import type { GroupView } from "@/server/commerce/group";
import { isFinal } from "@/server/domain/lifecycle";
import { ApiError, api, errorText } from "./api";

const POLL_MS = 5000;

export type FriendDetails = { name: string; diet: string; allergens: string[] };

/** A group order as a friend sees it. The page asks again every few seconds, because others are choosing too. */
export function useGroup(code: string) {
  const path = `/api/groups/${code}`;
  const [group, setGroup] = useState<GroupView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setSaving] = useState(false);
  /** Goes up with every change, so a slow poll cannot bring back what was there before it. */
  const version = useRef(0);

  async function load() {
    const started = version.current;
    try {
      const fresh = await api<GroupView>(path);
      if (version.current !== started) return;
      setGroup(fresh);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }

  const poll = useEffectEvent((isFirst: boolean) => {
    if (isFirst || (!isSaving && document.visibilityState === "visible")) void load();
  });
  const isOver = group !== null && (group.status === "closed" || (group.order !== null && isFinal(group.order.status)));
  useEffect(() => {
    if (isOver) return;
    poll(true);
    const timer = setInterval(() => poll(false), POLL_MS);
    return () => clearInterval(timer);
  }, [isOver]);

  async function put(to: string, body: unknown): Promise<void> {
    version.current++;
    setSaving(true);
    try {
      setGroup(await api<GroupView>(`${path}/${to}`, "PUT", body));
      setError(null);
    } finally {
      version.current++;
      setSaving(false);
    }
  }

  return {
    group,
    error,
    isSaving,
    /** Throws what the server did not accept, for the form to show. */
    saveDetails: (details: FriendDetails) => put("me", details),
    /** Quantity 0 removes the dish. */
    async setQuantity(dishId: string, quantity: number) {
      try {
        await put(`items/${dishId}`, { quantity });
      } catch (e) {
        // The order may have been placed a moment ago, and then the whole page is a different one.
        if (e instanceof ApiError && e.code === "CONFLICT") await load();
        setError(errorText(e));
      }
    },
  };
}
