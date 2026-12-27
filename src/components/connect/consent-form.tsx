import type { AuthedUser } from "@/server/auth/tokens";
import type { AuthRequest } from "@/server/oauth/authorize";
import { isLoopback } from "@/server/oauth/clients";
import { Button } from "../ui/button";

const CAN = [
  "See your name, food rules, budget, delivery address and past orders",
  "Search, change your cart and make a link for friends",
];

const ORDERS = [
  {
    value: "yes",
    label: "It may place and cancel orders",
    about: "Twiggy tells it to show you the bill and wait for your yes, but cannot see whether it did.",
  },
  { value: "no", label: "It may only fill my cart", about: "You check out on this site yourself. The server refuses an order from the app." },
];

/** A plain form without a script, so it works in the small windows that some apps open. */
export function ConsentForm({ request, user, fields }: { request: AuthRequest; user: AuthedUser; fields: Array<[string, string]> }) {
  const target = new URL(request.redirectUri);
  const onThisComputer = isLoopback(target);
  return (
    <form method="post" action="/oauth/decision" className="space-y-6">
      {fields.map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <p>
        An app that calls itself <strong className="wrap-anywhere">{request.client.name}</strong> wants to use Twiggy as{" "}
        <strong className="wrap-anywhere">{user.name}</strong>
        {!user.email.endsWith("@guest.invalid") && <span className="wrap-anywhere"> ({user.email})</span>}.
      </p>
      <div className="border-t-3 border-ink pt-4">
        <h2 className="font-display text-2xl">It will be able to</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {CAN.map((ability) => (
            <li key={ability}>{ability}</li>
          ))}
        </ul>
        <fieldset className="mt-5 space-y-3">
          <legend className="mb-2 font-semibold">And orders?</legend>
          {ORDERS.map(({ value, label, about }) => (
            <label key={value} className="flex min-h-11 cursor-pointer gap-3">
              <input type="radio" name="orders" value={value} defaultChecked={value === "yes"} className="mt-1 size-5 shrink-0 accent-action" />
              <span>
                <span className="block font-semibold">{label}</span>
                <span className="block text-ink-soft">{about}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="mt-5">It cannot see your password or change your profile. Your food rules are checked on every order.</p>
      </div>
      <div className="bill-yellow rounded-xl border-3 border-ink bg-paper p-4">
        <p>
          Next you go to{" "}
          <strong className="wrap-anywhere">
            {onThisComputer ? `an app on this computer (${target.host})` : target.protocol === "https:" ? target.host : `${target.protocol}//${target.host}`}
          </strong>
          . Twiggy cannot check who made this app, so press Allow only if you have just started to connect it yourself.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" name="decision" value="allow" className="min-w-32">
          Allow
        </Button>
        <Button type="submit" name="decision" value="deny" look="outline" className="min-w-32">
          Cancel
        </Button>
      </div>
      <p className="text-ink-soft">You can disconnect the app at any time on the Connect page.</p>
    </form>
  );
}
