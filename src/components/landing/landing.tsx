import { CITIES } from "@/server/domain/cities";
import { rupees } from "@/lib/client/format";
import { HIGH_VALUE_LIMIT } from "@/server/domain/guards";
import { ButtonLink } from "../ui/button";
import { Genie } from "../ui/genie";
import { ComicStrip } from "./comic-strip";
import { DemoButton } from "./demo-button";
import { OwnAssistant } from "./own-assistant";

const CHECKS: Array<[what: string, how: string]> = [
  ["Allergens and diet", "Set them once. A dish that breaks them is blocked by the server, even if you ask for it by name."],
  ["Your yes", "You see the items, the total, the address and the time first. Nothing is placed until you confirm."],
  ["A second yes", `If the total is above ${rupees(HIGH_VALUE_LIMIT)} or over your budget, we ask again and say why.`],
  ["Open or closed", "A closed restaurant can show up in search, but it cannot take an order."],
];

const WIDTH = "mx-auto max-w-6xl px-4 sm:px-6";

export function Landing() {
  return (
    <main className="pb-16">
      <div className={`${WIDTH} grid items-center gap-8 pt-8 lg:grid-cols-[1.15fr_1fr] lg:gap-12 lg:pt-12`}>
        <div>
          <h1 className="font-display text-6xl leading-[0.98] sm:text-7xl lg:text-8xl">
            Say what you want to eat. Read the bill.{" "}
            <span className="inline-block -rotate-2 rounded-xl border-3 border-ink bg-marigold px-3 pt-1 text-on-marigold">Say yes!</span>
          </h1>
          <p className="mt-6 max-w-prose text-lg">
            Khana is Hindi for food, and for eating it. Order in plain words, by typing or by voice: Khana searches
            restaurants near you, fills the cart, shows you the bill, and follows the order to your door. You can also{" "}
            <a href="#assistant" className="font-semibold underline underline-offset-4">
              order from Claude Code and other AI assistants
            </a>
            , or send a link and order together with friends.
          </p>
          <div className="mt-8 flex flex-wrap gap-4">
            <DemoButton />
            <ButtonLink href="/signup" look="outline">
              Create an account
            </ButtonLink>
            <ButtonLink href="/login" look="plain" className="px-1!">
              Log in
            </ButtonLink>
          </div>
          <p className="mt-4 max-w-prose">
            The demo opens a private throwaway account: vegetarian, allergic to peanuts, a {rupees(500)} budget, in Bengaluru.
          </p>
        </div>
        <div className="panel rays relative overflow-hidden px-4 pt-5">
          <p className="bubble bubble-down w-fit bg-paper px-5 py-2 font-display text-2xl text-ink sm:text-3xl">Hungry? Make a wish!</p>
          <Genie pose="hello" className="floating mx-auto mt-3 h-80 w-auto sm:h-96" />
        </div>
      </div>

      <section className={`${WIDTH} pt-14`}>
        <h2 className="mb-5 font-display text-4xl sm:text-5xl">One order in four pictures</h2>
        <ComicStrip />
      </section>

      <section className={`${WIDTH} pt-14`}>
        <h2 className="font-display text-4xl sm:text-5xl">What is checked on every order</h2>
        <dl className="mt-5 grid gap-5 sm:grid-cols-2">
          {CHECKS.map(([what, how]) => (
            <div key={what} className="panel px-5 py-4">
              <dt className="font-display text-2xl">{what}</dt>
              <dd className="mt-1 max-w-prose">{how}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6">
          <ButtonLink href="/safety">Try to break it</ButtonLink>
        </p>
      </section>

      <OwnAssistant />
      <p className={`${WIDTH} pt-10`}>
        All restaurants here are sample data, in {CITIES.slice(0, -1).join(", ")} and {CITIES.at(-1)}. No money is taken and no
        food is sent.
      </p>
    </main>
  );
}
