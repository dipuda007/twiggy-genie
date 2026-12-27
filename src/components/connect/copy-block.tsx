"use client";

import { useState } from "react";
import { Button } from "../ui/button";

/** Text to copy. It can also be selected by hand, for browsers that block clipboard access. */
export function CopyBlock({ label, text }: { label: string; text: string }) {
  const [result, setResult] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("Copied");
    } catch {
      setResult("Could not copy. Select the text and copy it.");
    }
  }

  return (
    <div>
      <pre tabIndex={0} role="group" aria-label={label} className="overflow-x-auto rounded-lg border-2 border-ink bg-counter p-3 text-sm">
        {text}
      </pre>
      <div className="mt-2 flex items-center gap-3">
        <Button look="outline" onClick={copy} aria-label={`Copy ${label}`}>
          Copy
        </Button>
        <span role="status">{result}</span>
      </div>
    </div>
  );
}
