import { CITIES } from "@/server/domain/cities";
import { rupees } from "@/lib/client/format";
import { HIGH_VALUE_LIMIT } from "@/server/domain/guards";
import { ButtonLink } from "../ui/button";
import { ChatPreview } from "./chat-preview";
import { DemoButton } from "./demo-button";
import { OwnAssistant } from "./own-assistant";

const CHECKS: Array<[what: string, how: string]> = [
  ["Allergens and diet", "Set them once. A dish that breaks them is blocked by the server, even if you ask for it by name."],
  ["Your yes", "You see the items, the total, the address and the time first. Nothing is placed until you confirm."],
  ["A second yes", `If the total is above ${rupees(HIGH_VALUE_LIMIT)} or over your budget, we ask again and say why.`],
  ["Open or closed", "A closed restaurant can show up in search, but it cannot take an order."],
];

const WIDTH = "mx-auto max-w-5xl px-4 sm:px-6";

export function Landing() {
  return (
    <main className="pb-16">
      <div className="glow">
        <div className={`${WIDTH} pt-16 text-center sm:pt-24`}>
          <p className="text-ink-soft">
            <span lang="hi">खाना</span> is Hindi for food, and for eating it
          </p>
          <h1 className="mt-5 text-5xl font-semibold tracking-tighter text-balance sm:text-6xl lg:text-7xl">
            <span className="block">Say what you want to eat.</span> <span className="block">Read the bill. Say yes.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-xl text-lg text-pretty text-ink-soft">
            Order in plain words, by typing or by voice. Khana finds the dish, fills the cart and follows the order to your
            door. It also works from{" "}
            <a href="#assistant" className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
              Claude Code and other AI assistants
            </a>
            , and with friends.
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <DemoButton />
            <ButtonLink href="/signup" look="outline">
              Create an account
            </ButtonLink>
          </div>
          <p className="mx-auto mt-4 max-w-prose text-sm text-ink-soft">
            The demo is a private throwaway account: vegetarian, allergic to peanuts, a {rupees(500)} budget, in Bengaluru.
          </p>
          <div className="pt-14">
            <ChatPreview />
          </div>
        </div>
      </div>

      <section className={`${WIDTH} pt-24`}>
        <h2 className="text-3xl font-semibold tracking-tight">Checked on every order</h2>
        <dl className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-rule bg-rule sm:grid-cols-2">
          {CHECKS.map(([what, how]) => (
            <div key={what} className="bg-counter p-6">
              <dt className="font-semibold">{what}</dt>
              <dd className="mt-1.5 text-ink-soft">{how}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6">
          <ButtonLink href="/safety" look="outline">
            Try to break it
          </ButtonLink>
        </p>
      </section>

      <OwnAssistant />
      <p className={`${WIDTH} pt-24 text-sm text-ink-soft`}>
        All restaurants here are sample data, in {CITIES.slice(0, -1).join(", ")} and {CITIES.at(-1)}. No money is taken and no
        food is sent.
      </p>
    </main>
  );
}
