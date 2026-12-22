"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const NEAR_BOTTOM_PX = 40;

/**
 * Keeps a scroll box at the newest entry, but only while the user is already there.
 * Once they scroll up to read, it stays put until they come back or press the button.
 */
export function useStickToBottom() {
  const box = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const sticking = useRef(true);
  const lastTop = useRef(0);
  const [away, setAway] = useState(false);

  const toBottom = useCallback(() => {
    sticking.current = true;
    setAway(false);
    box.current?.scrollTo({ top: box.current.scrollHeight });
  }, []);

  function onScroll() {
    const el = box.current;
    if (!el) return;
    // New entries move the bottom away without moving the view, so only a move up means "I am reading".
    if (el.scrollTop < lastTop.current) sticking.current = false;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX) sticking.current = true;
    lastTop.current = el.scrollTop;
    setAway(!sticking.current);
  }

  useEffect(() => {
    if (!content.current || !box.current) return;
    // Watching sizes covers every cause at once: new text, new cards, opened details, the keyboard.
    const observer = new ResizeObserver(() => sticking.current && toBottom());
    observer.observe(content.current);
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [toBottom]);

  return { box, content, away, toBottom, onScroll };
}
