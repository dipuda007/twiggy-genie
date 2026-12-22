import type { VegType } from "@/server/domain/guards";
import { rupees } from "@/lib/client/format";
import { VegMark } from "./veg-mark";

type Line = { dish_id: string; name: string; quantity: number; line_total: number; veg_type?: VegType };

/** Items and total as a ruled table. Prices are all-inclusive, so there are no fee rows. */
export function BillTable({ items, total }: { items: Line[]; total: number }) {
  return (
    <table className="w-full border-y-2 border-ink text-left">
      <thead>
        <tr className="border-b border-rule text-sm text-ink-soft">
          <th scope="col" className="w-10 py-1 font-normal">
            Qty
          </th>
          <th scope="col" className="border-l border-rule px-2 py-1 font-normal">
            Item
          </th>
          <th scope="col" className="w-20 border-l border-rule py-1 pl-2 text-right font-normal">
            Amount
          </th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.dish_id} className="border-b border-rule align-top">
            <td className="py-1.5">{item.quantity}</td>
            <td className="border-l border-rule px-2 py-1.5">
              <span className="flex items-start gap-2">
                {item.veg_type && <VegMark type={item.veg_type} />}
                <span className="min-w-0 wrap-anywhere">{item.name}</span>
              </span>
            </td>
            <td className="border-l border-rule py-1.5 pl-2 text-right">{rupees(item.line_total)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colSpan={2} className="py-2 font-semibold">
            Total, no extra fees
          </th>
          <td className="py-2 pl-2 text-right text-xl font-bold">{rupees(total)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
