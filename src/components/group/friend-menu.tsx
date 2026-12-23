import { allergenLabel, rupees } from "@/lib/client/format";
import type { GroupView } from "@/server/commerce/group";
import { VegMark } from "../bill/veg-mark";
import { QuantityStepper } from "../cart/quantity-stepper";
import { Button } from "../ui/button";
import { Section } from "../ui/section";

type Dish = GroupView["menu"][number];
type Props = {
  menu: Dish[];
  chosen: Map<string, number>;
  locked: boolean;
  onQuantity: (dishId: string, quantity: number) => void;
};

/** The menu for one friend. What this friend cannot have is listed apart, with the reason. */
export function FriendMenu({ menu, chosen, locked, onQuantity }: Props) {
  const allowed = menu.filter((dish) => dish.orderable);
  const blocked = menu.filter((dish) => !dish.orderable);
  return (
    <Section title="Menu">
      {allowed.length === 0 && <p>Nothing on this menu fits your diet and allergies.</p>}
      <ul className="border-t border-rule">
        {allowed.map((dish) => (
          <li key={dish.dish_id} className="flex items-center gap-4 border-b border-rule py-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-start gap-2 font-semibold">
                <VegMark type={dish.veg_type} />
                <span className="min-w-0 wrap-anywhere">{dish.name}</span>
              </p>
              <p className="text-sm text-ink-soft">{describe(dish)}</p>
            </div>
            <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-4">
              <span>{rupees(dish.price)}</span>
              {chosen.has(dish.dish_id) ? (
                <QuantityStepper
                  dish={dish.name}
                  quantity={chosen.get(dish.dish_id)!}
                  locked={locked}
                  onQuantity={(quantity) => onQuantity(dish.dish_id, quantity)}
                />
              ) : (
                <Button look="outline" className="w-31" aria-label={`Add ${dish.name}`} disabled={locked} onClick={() => onQuantity(dish.dish_id, 1)}>
                  Add
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      {blocked.length > 0 && (
        <details>
          <summary className="min-h-11 py-2 font-semibold underline underline-offset-4">
            {blocked.length === 1 ? "1 dish does not fit you" : `${blocked.length} dishes do not fit you`}
          </summary>
          <ul className="space-y-1 text-ink-soft">
            {blocked.map((dish) => (
              <li key={dish.dish_id}>{dish.blocked_reasons[0]}</li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function describe({ spice_level: spice, rating, allergens }: Dish): string {
  const contains = allergens.length > 0 ? `contains ${allergens.map(allergenLabel).join(", ")}` : "no allergens listed";
  return `Rated ${rating}, spice ${spice} of 5, ${contains}`;
}
