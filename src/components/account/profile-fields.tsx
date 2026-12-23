"use client";

import { useState } from "react";
import type { Profile } from "@/lib/client/types";
import { AREAS, CITIES, type City } from "@/server/domain/cities";
import { SelectField, TextField } from "../ui/field";
import { Section } from "../ui/section";
import { FoodRulesFields } from "./food-rules-fields";

/** Address and food rules, shared by sign up and profile. Values are read from the form on submit. */
export function ProfileFields({ initial }: { initial?: Profile }) {
  const [city, setCity] = useState<City>(initial?.city ?? CITIES[0]);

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
        <FoodRulesFields initial={initial} />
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
