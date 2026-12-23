import { KNOWN_ALLERGENS } from "@/server/domain/allergens";
import type { City } from "@/server/domain/cities";
import type { Diet } from "@/server/domain/guards";
import type { Profile } from "./types";

const known: readonly string[] = KNOWN_ALLERGENS;

/** Allergens we have no chip for. They still have to be shown, or saving would drop them. */
export function otherAllergens(allergens: string[]): string {
  return allergens.filter((allergen) => !known.includes(allergen)).join(", ");
}

/** Reads the fields drawn by ProfileFields. The server validates them again. */
export function readProfile(form: FormData): Profile {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  // The chips and the text field share one name, and the text can hold several allergens.
  const allergens = form.getAll("allergens").flatMap((value) => String(value).split(","));
  return {
    diet: text("diet") as Diet,
    allergens: allergens.map((word) => word.trim()).filter(Boolean),
    budget: text("budget") ? Number(text("budget")) : null,
    city: text("city") as City,
    area: text("area"),
    address_line: text("address_line"),
  };
}
