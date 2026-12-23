import { randomBytes } from "node:crypto";

/** Unguessable ids: a confirmation or order id cannot be found by counting. */
export function newId(prefix: "usr" | "tok" | "cnf" | "ord" | "cnv" | "msg" | "grp" | "frd" | "app"): string {
  return `${prefix}_${randomBytes(15).toString("base64url")}`;
}
