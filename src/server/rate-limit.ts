import { DomainError } from "./errors";

const windows = new Map<string, { count: number; resetAt: number }>();

/**
 * Fixed-window limiter held in memory. Each serverless instance counts separately, so this
 * slows abuse down rather than enforcing an exact quota.
 */
export function rateLimit(key: string, limit: number, windowMs: number, cost = 1): void {
  const now = Date.now();
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    if (windows.size > 5000) windows.clear();
    windows.set(key, { count: cost, resetAt: now + windowMs });
    return;
  }
  current.count += cost;
  if (current.count > limit) throw new DomainError("RATE_LIMITED", "Too many requests. Please wait a moment and try again.");
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}
