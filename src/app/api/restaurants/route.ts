import { z } from "zod";
import { searchRestaurants } from "@/server/commerce/search";
import { searchInput } from "@/server/mcp/schemas";
import { respondAs } from "@/server/route";

// Query strings are text, so numbers and booleans are converted before the shared schema runs.
const number = z.coerce.number().optional();
const flag = z.enum(["true", "false"]).transform((v) => v === "true").optional();
const queryString = z.strictObject({
  query: z.string().optional(),
  diet: z.string().optional(),
  exclude_allergens: z.string().transform((list) => list.split(",")).optional(),
  cuisine: z.string().optional(),
  sort_by: z.string().optional(),
  veg_only: flag,
  include_closed: flag,
  max_price: number,
  min_rating: number,
  max_eta_minutes: number,
  min_spice: number,
  max_spice: number,
  limit: number,
});

export function GET(req: Request) {
  return respondAs(req, async (db, user) => {
    const raw = Object.fromEntries([...new URL(req.url).searchParams].filter(([, value]) => value !== ""));
    return searchRestaurants(db, user.id, searchInput.parse(queryString.parse(raw)));
  });
}
