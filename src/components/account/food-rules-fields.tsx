import { DIET_LABELS, allergenLabel } from "@/lib/client/format";
import { otherAllergens } from "@/lib/client/profile-form";
import type { Profile } from "@/lib/client/types";
import { KNOWN_ALLERGENS } from "@/server/domain/allergens";
import type { Diet } from "@/server/domain/guards";
import { FieldProblem, TextField } from "../ui/field";
import { useFieldProblem } from "../ui/form";
import { Icon } from "../ui/icons";

const DIET_HINTS: Array<[Diet, string]> = [
  ["veg", "no meat, fish or egg"],
  ["jain", "vegetarian, and only dishes marked Jain-friendly"],
  ["eggetarian", "vegetarian plus egg"],
  ["nonveg", "no limits"],
];

/** Diet and allergies, for the user's own profile and for a friend who joins a group order. */
export function FoodRulesFields({ initial }: { initial?: Pick<Profile, "diet" | "allergens"> }) {
  const problem = useFieldProblem("diet");
  return (
    <>
      <fieldset>
        <legend className="mb-1 font-semibold">Diet</legend>
        {DIET_HINTS.map(([diet, hint]) => (
          <label key={diet} className="flex min-h-11 items-center gap-3">
            <input
              type="radio"
              name="diet"
              value={diet}
              required
              defaultChecked={initial?.diet === diet}
              className="size-5 accent-action"
            />
            <span>
              <span className="font-semibold">{DIET_LABELS[diet]}</span>
              <span className="text-ink-soft">, {hint}</span>
            </span>
          </label>
        ))}
        <FieldProblem text={problem} />
      </fieldset>
      <fieldset>
        <legend className="mb-2 font-semibold">Allergens to avoid</legend>
        <div className="flex flex-wrap gap-2">
          {KNOWN_ALLERGENS.map((allergen) => (
            <AllergenChip key={allergen} allergen={allergen} checked={initial?.allergens.includes(allergen) ?? false} />
          ))}
        </div>
      </fieldset>
      <TextField
        label="Other allergens"
        // The same name as the chips, because the server knows only one list.
        name="allergens"
        hint="Separate with commas. If our menus have no data on one, we warn you but cannot check it."
        defaultValue={initial && otherAllergens(initial.allergens)}
      />
    </>
  );
}

function AllergenChip({ allergen, checked }: { allergen: string; checked: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-1.5 rounded-sm border-2 border-ink-soft bg-paper px-3 has-checked:border-ink has-checked:bg-ink has-checked:text-paper has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-action">
      <input type="checkbox" name="allergens" value={allergen} defaultChecked={checked} className="peer sr-only" />
      <span className="hidden peer-checked:inline">
        <Icon name="check" className="size-4" />
      </span>
      <span className="first-letter:uppercase">{allergenLabel(allergen)}</span>
    </label>
  );
}
