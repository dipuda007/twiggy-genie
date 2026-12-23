"use client";

import { useState } from "react";
import { DIET_LABELS, allergenLabel } from "@/lib/client/format";
import { otherAllergens } from "@/lib/client/profile-form";
import type { Profile } from "@/lib/client/types";
import { KNOWN_ALLERGENS } from "@/server/domain/allergens";
import { AREAS, CITIES, type City } from "@/server/domain/cities";
import type { Diet } from "@/server/domain/guards";
import { FieldProblem, SelectField, TextField } from "../ui/field";
import { useFieldProblem } from "../ui/form";
import { Icon } from "../ui/icons";
import { Section } from "../ui/section";

const DIET_HINTS: Array<[Diet, string]> = [
  ["veg", "no meat, fish or egg"],
  ["jain", "vegetarian, and only dishes marked Jain-friendly"],
  ["eggetarian", "vegetarian plus egg"],
  ["nonveg", "no limits"],
];

/** Address and food rules, shared by sign up and profile. Values are read from the form on submit. */
export function ProfileFields({ initial }: { initial?: Profile }) {
  const [city, setCity] = useState<City>(initial?.city ?? CITIES[0]);
  const dietProblem = useFieldProblem("diet");

  return (
    <>
      <Section title="Where to deliver">
        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="City"
            name="city"
            options={CITIES}
            value={city}
            onChange={(event) => setCity(event.target.value as City)}
          />
          <SelectField
            // A new city needs a fresh list, starting at its first area.
            key={city}
            label="Area"
            name="area"
            options={AREAS[city].map((area) => area.name)}
            defaultValue={city === initial?.city ? initial.area : undefined}
          />
        </div>
        <TextField
          label="Flat, building and street"
          name="address_line"
          required
          minLength={3}
          maxLength={160}
          autoComplete="address-line1"
          defaultValue={initial?.address_line}
        />
      </Section>

      <Section title="What you eat">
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
          <FieldProblem text={dietProblem} />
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
        <TextField
          label="Usual budget for one order, in rupees"
          name="budget"
          type="number"
          inputMode="numeric"
          min={1}
          max={100000}
          hint="Optional. Going over it needs a second yes."
          defaultValue={initial?.budget ?? undefined}
        />
      </Section>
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
