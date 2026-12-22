"use client";

import { useSyncExternalStore } from "react";

const neverChanges = () => () => {};

/** Reads something only the browser knows. The server render gets `fallback`, so hydration matches. */
export function useBrowserValue<T extends string | boolean>(read: () => T, fallback: T): T {
  return useSyncExternalStore(neverChanges, read, () => fallback);
}
