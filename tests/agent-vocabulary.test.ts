import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MENU, dishPhrases, dishesNamedIn } from "@/server/agent/reader/vocabulary";

function dataset<T>(file: string): T[] {
  return JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), "utf8")) as T[];
}

describe("the parser's vocabulary", () => {
  it("has exactly the dishes and cuisines of the dataset", () => {
    const names = dataset<{ name: string }>("dishes.json").map(({ name }) => name.split(" (")[0]);
    expect(Object.values(MENU).flat().sort()).toEqual([...new Set(names)].sort());
    const cuisines = dataset<{ cuisine: string }>("restaurants.json").map(({ cuisine }) => cuisine);
    expect(Object.keys(MENU).sort()).toEqual([...new Set(cuisines)].sort());
  });

  it.each([
    ["masala dosa idli", ["masala dosa", "idli"]],
    ["egg fried rice chilli paneer", ["egg fried rice", "chilli paneer"]],
    ["mutton noodles", ["mutton noodles"]],
  ])("splits food words into dishes: %s", (words, dishes) => {
    expect(dishPhrases(words.split(" "))).toEqual(dishes);
  });

  it("finds the longest dish name in a sentence", () => {
    expect(dishesNamedIn("Try the Mysore Masala Dosa.")).toEqual(["mysore masala dosa"]);
  });
});
