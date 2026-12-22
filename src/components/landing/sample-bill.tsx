import { Bill, BillFacts } from "../bill/bill";
import { BillTable } from "../bill/bill-table";

/** Dishes and prices are from the sample data. */
const ITEMS = [
  { dish_id: "D0001", name: "Mysore Masala Dosa", quantity: 1, line_total: 343, veg_type: "veg" as const },
  { dish_id: "D0005", name: "Idli Sambar", quantity: 2, line_total: 572, veg_type: "veg" as const },
];

export function SampleBill() {
  return (
    <figure className="mx-auto w-full max-w-md space-y-4 lg:pt-4">
      <p className="ml-auto w-fit max-w-[85%] bg-band px-4 py-2.5 text-on-band">
        A spicy dosa and two plates of idli. I am allergic to peanuts.
      </p>
      <p className="border-l-2 border-rule pl-3 text-sm text-ink-soft">Searched restaurants, then added 2 dishes</p>
      <Bill copy="yellow" title="Chaat Hub 1" side="Bengaluru">
        <BillTable items={ITEMS} total={915} />
        <BillFacts
          facts={[
            ["Your rules", "Vegetarian, no peanut"],
            ["Deliver to", "14 Church Street, MG Road, Bengaluru"],
          ]}
        />
      </Bill>
      <figcaption className="text-sm text-ink-soft">An example of a chat and its bill.</figcaption>
    </figure>
  );
}
