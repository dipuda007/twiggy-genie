"use client";

import { type ReactNode, type Ref, useEffect, useEffectEvent, useState } from "react";
import type { ChatState } from "@/lib/client/chat-state";
import { type VoiceLanguage, useSpeechInput } from "@/lib/client/use-voice";
import { Icon } from "../ui/icons";
import { MicControls } from "./voice-controls";

const MAX_LENGTH = 1000;
const ROUND = "grid size-11 place-items-center rounded-sm bg-action text-on-action disabled:opacity-40";

type Props = {
  inputRef: Ref<HTMLTextAreaElement>;
  placeholder: string;
  phase: ChatState["phase"];
  /** A bill waits for a yes. */
  hasOpenBill: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
  /** Extra controls next to the mic. */
  children: ReactNode;
};

export function Composer({ inputRef, placeholder, phase, hasOpenBill, onSend, onStop, children }: Props) {
  const [draft, setDraft] = useState("");
  const [language, setLanguage] = useState<VoiceLanguage>("en-IN");
  // Speech lands in the box, not in the chat, so a misheard word can be fixed before sending.
  const speech = useSpeechInput(setDraft);

  /** Enter was pressed before the chat had loaded. The message goes out as soon as it can. */
  const [isWaiting, setIsWaiting] = useState(false);

  const canSend = (phase === "ready" || phase === "loading") && draft.trim() !== "";

  function submit() {
    if (!canSend) return;
    speech.stop();
    setIsWaiting(phase === "loading");
    if (phase === "loading") return;
    onSend(draft.trim());
    setDraft("");
  }

  const sendWaiting = useEffectEvent(() => {
    if (!isWaiting) return;
    // A yes that was typed before the bill was on the screen must not confirm it.
    if (hasOpenBill) setIsWaiting(false);
    else submit();
  });
  useEffect(() => {
    if (phase === "ready") sendWaiting();
  }, [phase]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="border-2 border-ink-soft bg-paper focus-within:border-action"
    >
      <textarea
        ref={inputRef}
        // The target of the "Skip to message" link.
        id="message"
        rows={1}
        aria-label="Message"
        placeholder={speech.listening ? "Listening" : placeholder}
        maxLength={MAX_LENGTH}
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
          setIsWaiting(false);
        }}
        onKeyDown={(event) => {
          // While an Indian-language keyboard is composing, Enter picks a word.
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          submit();
        }}
        className="block field-sizing-content max-h-40 min-h-11 w-full resize-none px-3 pt-2.5 text-base outline-none placeholder:text-ink-soft"
      />
      {speech.error && (
        <p role="alert" className="px-3 text-sm text-chilli">
          {speech.error}
        </p>
      )}
      <div className="flex items-center gap-1 p-1">
        {speech.supported && (
          <MicControls
            listening={speech.listening}
            language={language}
            onLanguage={setLanguage}
            onToggle={() => (speech.listening ? speech.stop() : speech.start(language))}
          />
        )}
        {children}
        <span className="flex-1" />
        {phase === "replying" ? (
          <button type="button" aria-label="Stop the reply" onClick={onStop} className={ROUND}>
            <Icon name="stop" />
          </button>
        ) : (
          <button type="submit" aria-label="Send" disabled={!canSend || isWaiting} className={ROUND}>
            <Icon name="send" />
          </button>
        )}
      </div>
    </form>
  );
}
