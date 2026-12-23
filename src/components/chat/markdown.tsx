import { Fragment, type ReactNode } from "react";

/**
 * Renders the small part of markdown the genie uses: bold, line breaks and bullet lists.
 * Everything becomes React text nodes, so HTML in a reply is shown as text and never runs.
 * Only a link to a group order on this site can be clicked, because a model could write any other.
 */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let bullets: string[] = [];

  const closeList = () => {
    if (bullets.length === 0) return;
    blocks.push(
      <ul key={blocks.length} className="my-1 list-disc space-y-1 pl-5 marker:text-ink-soft">
        {bullets.map((bullet, i) => (
          <li key={i}>{withBold(bullet)}</li>
        ))}
      </ul>,
    );
    bullets = [];
  };

  for (const line of text.split("\n")) {
    const bullet = /^\s*[-*•]\s+(.*)/.exec(line);
    if (bullet) {
      bullets.push(bullet[1] ?? "");
      continue;
    }
    closeList();
    if (line.trim()) blocks.push(<p key={blocks.length}>{withBold(line)}</p>);
  }
  closeList();

  return <div className="space-y-1.5 wrap-anywhere">{blocks}</div>;
}

/** Splitting on a captured group puts the bold parts at the odd positions. */
function withBold(line: string): ReactNode {
  return line
    .split(/\*\*(.+?)\*\*/)
    .map((part, i) => (i % 2 === 1 ? <strong key={i}>{part}</strong> : <Fragment key={i}>{withGroupLinks(part)}</Fragment>));
}

function withGroupLinks(text: string): ReactNode {
  return text.split(/(https?:\/\/\S+\/group\/[\w-]+)/).map((part, i) =>
    i % 2 === 1 && part.startsWith(`${window.location.origin}/group/`) ? (
      <a key={i} href={part} target="_blank" className="font-semibold underline underline-offset-4">
        {part}
      </a>
    ) : (
      part
    ),
  );
}
