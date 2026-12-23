/**
 * Where to go after logging in. Only the page that connects an app may be asked for: a free choice
 * would let a link send people from our log in page to any other site.
 */
export function returnPath(next: string | string[] | undefined): string {
  return typeof next === "string" && next.startsWith("/oauth/authorize?") ? next : "/";
}

/** Keeps the way back while the user moves between log in and sign up. */
export function withReturn(page: "/login" | "/signup", next: string): string {
  return next === "/" ? page : `${page}?next=${encodeURIComponent(next)}`;
}
