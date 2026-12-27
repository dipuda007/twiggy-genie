/** For headings in the comic font. Its 7 looks like a 1, so digits are set in the body font: "Corner 77" must not read as "Corner 11". */
export function ComicText({ children }: { children: string }) {
  return children.split(/(\d+)/).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="font-sans font-extrabold">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
