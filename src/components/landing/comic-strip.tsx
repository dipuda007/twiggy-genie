import type { ComponentProps } from "react";
import { Genie } from "../ui/genie";

type Scene = { caption: string; said: string; pose: ComponentProps<typeof Genie>["pose"]; paper: string };

/** Dishes, prices and the peanut are from the sample data. */
const SCENES: Scene[] = [
  { caption: "You make a wish", said: "Something spicy under ₹300? Coming up!", pose: "hello", paper: "bg-paper" },
  { caption: "The genie keeps your rules", said: "Bhel Puri has peanuts. Not for you!", pose: "stop", paper: "bg-pink-paper" },
  { caption: "You read the bill first", said: "One Mysore Masala Dosa, ₹272. Yes?", pose: "bill", paper: "bg-yellow-paper" },
  { caption: "Only then it moves", said: "You said yes. On my way!", pose: "ride", paper: "bg-paper" },
];

/** One order as a comic. */
export function ComicStrip() {
  return (
    <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {SCENES.map(({ caption, said, pose, paper }) => (
        <li key={pose} className={`panel flex flex-col overflow-hidden ${paper}`}>
          <h3 className="border-b-3 border-ink bg-marigold px-3 py-1.5 font-bold text-on-marigold">{caption}</h3>
          <p className="bubble bubble-down m-4 mb-5 bg-paper px-4 py-2 text-lg leading-snug font-semibold">{said}</p>
          <Genie pose={pose} className="mx-auto mt-auto h-52 w-auto pb-3" />
        </li>
      ))}
    </ol>
  );
}
