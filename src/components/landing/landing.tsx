import { CITIES } from "@/server/domain/cities";
import { rupees } from "@/lib/client/format";
import { HIGH_VALUE_LIMIT } from "@/server/domain/guards";
import { ButtonLink } from "../ui/button";
import { DemoButton } from "./demo-button";
import { OwnAssistant } from "./own-assistant";
import { SampleBill } from "./sample-bill";

const CHECKS: Array<[what: string, how: string]> = [
  ["Allergens and diet", "Set them once. A dish that breaks them is blocked by the server, even if you ask for it by name."],
  ["Your yes", "You see the items, the total, the address and the time first. Nothing is placed until you confirm."],
  ["A second yes", `If the total is above ${rupees(HIGH_VALUE_LIMIT)} or over your budget, we ask again and say why.`],
  ["Open or closed", "A closed restaurant can show up in search, but it cannot take an order."],
];

export function Landing() {
  return (
    <main>
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:py-16">
        <div className="lg:pt-6">
          <h1 className="font-display text-5xl leading-[1.05] sm:text-6xl lg:text-7xl">
            Say what you want to eat. Read the bill. Say yes.
          </h1>
          <p className="mt-6 max-w-prose text-lg">
            Twiggy Genie takes a food order in plain words, by typing or by voice. It searches restaurants near you, fills the
            cart, shows you the bill, and follows the order to your door.
          </p>
          <p className="mt-4 max-w-prose text-lg">
            It is also an MCP server, so you can{" "}
            <a href="#assistant" className="font-semibold underline underline-offset-4">
              order from Claude Code and other AI assistants
            </a>
            .
          </p>
          <p className="mt-4 max-w-prose text-lg">
            Ordering together? Send your friends a link. Each of them picks from the same menu, with their own diet and allergies
            checked.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <DemoButton />
            <ButtonLink href="/signup" look="outline">
              Create an account
            </ButtonLink>
            <ButtonLink href="/login" look="plain" className="px-1!">
              Log in
            </ButtonLink>
          </div>
          <p className="mt-3 max-w-prose">
            The demo opens a private throwaway account: vegetarian, allergic to peanuts, a {rupees(500)} budget, in Bengaluru.
          </p>
          <p className="mt-6 max-w-prose text-ink-soft">
            All restaurants here are sample data, in {CITIES.slice(0, -1).join(", ")} and {CITIES.at(-1)}. No money is taken
            and no food is sent.
          </p>
        </div>
        <SampleBill />
      </div>

      <section className="bg-paper">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
          <h2 className="font-display text-3xl sm:text-4xl">What is checked on every order</h2>
          <dl className="mt-6 border-t-2 border-ink">
            {CHECKS.map(([what, how]) => (
              <div key={what} className="grid gap-1 border-b border-rule py-4 sm:grid-cols-[14rem_1fr] sm:gap-6">
                <dt className="text-lg font-semibold">{what}</dt>
                <dd className="max-w-prose">{how}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-6">
            <ButtonLink href="/safety" look="outline">
              Try to break it
            </ButtonLink>
          </p>
        </div>
      </section>

      <OwnAssistant />
    </main>
  );
}
