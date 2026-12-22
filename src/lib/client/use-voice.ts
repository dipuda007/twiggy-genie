"use client";

import { useEffect, useRef, useState } from "react";
import { useBrowserValue } from "./use-browser-value";

export const VOICE_LANGUAGES = [
  { code: "en-IN", label: "EN", name: "English" },
  { code: "hi-IN", label: "हिं", name: "Hindi" },
] as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number]["code"];

/** The part of the SpeechRecognition API we use. TypeScript does not ship types for it. */
interface Recognizer {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognizerClass = new () => Recognizer;

function findRecognizer(): RecognizerClass | undefined {
  const w = window as unknown as { SpeechRecognition?: RecognizerClass; webkitSpeechRecognition?: RecognizerClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const MIC_ERRORS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in your browser settings, or type instead.",
  "no-speech": "No speech was heard. Tap the mic and try again.",
  aborted: "",
};

/** Speech to text. `onText` gets the whole sentence so far each time it grows. */
export function useSpeechInput(onText: (text: string) => void) {
  const supported = useBrowserValue(() => findRecognizer() !== undefined, false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  const recognizer = useRef<Recognizer | null>(null);

  useEffect(() => () => recognizer.current?.abort(), []);

  function start(language: VoiceLanguage) {
    const Recognition = findRecognizer();
    if (!Recognition) return;
    const next = new Recognition();
    next.lang = language;
    next.interimResults = true;
    next.onresult = (event) => onText(Array.from(event.results, (result) => result[0]?.transcript ?? "").join(""));
    next.onerror = (event) => setError(MIC_ERRORS[event.error] ?? "Voice input failed. Please type instead.");
    next.onend = () => setListening(false);
    next.start();
    recognizer.current = next;
    setError("");
    setListening(true);
  }

  function stop() {
    recognizer.current?.stop();
    setError("");
  }

  return { supported, listening, error, start, stop };
}

/** Text to speech for replies, off until the user turns it on. */
export function useSpeechOutput() {
  const supported = useBrowserValue(() => "speechSynthesis" in window, false);
  const [enabled, setEnabled] = useState(false);
  // A reply can finish long after it was asked for, so `speak` must see the current choice.
  const enabledNow = useRef(false);

  function speak(markdown: string) {
    if (!enabledNow.current) return;
    const text = markdown.replaceAll("*", "");
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
  }

  function toggle() {
    if (enabled) window.speechSynthesis.cancel();
    enabledNow.current = !enabled;
    setEnabled(!enabled);
  }

  return { supported, enabled, toggle, speak };
}
