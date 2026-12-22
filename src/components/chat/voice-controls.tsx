import { VOICE_LANGUAGES, type VoiceLanguage } from "@/lib/client/use-voice";
import { Icon } from "../ui/icons";

const TOOL = "grid size-11 place-items-center rounded-sm hover:bg-ink/10";
const PRESSED = "bg-chilli/15 text-chilli";

type MicProps = {
  listening: boolean;
  language: VoiceLanguage;
  onLanguage: (language: VoiceLanguage) => void;
  onToggle: () => void;
};

export function MicControls({ listening, language, onLanguage, onToggle }: MicProps) {
  return (
    <>
      <button
        type="button"
        aria-pressed={listening}
        aria-label={listening ? "Stop listening" : "Speak your message"}
        onClick={onToggle}
        className={`${TOOL} ${listening ? PRESSED : ""}`}
      >
        <Icon name="mic" />
      </button>
      <fieldset className="flex">
        <legend className="sr-only">Voice language</legend>
        {VOICE_LANGUAGES.map(({ code, label, name }) => (
          <label
            key={code}
            className="grid size-11 place-items-center rounded-sm text-ink-soft has-checked:font-bold has-checked:text-ink has-checked:underline has-checked:underline-offset-4 has-focus-visible:outline-3 has-focus-visible:outline-action"
          >
            <input
              type="radio"
              name="voice-language"
              aria-label={name}
              checked={language === code}
              onChange={() => onLanguage(code)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </fieldset>
    </>
  );
}

export function ReadAloudToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={enabled}
      aria-label="Read replies aloud"
      title="Read replies aloud"
      onClick={onToggle}
      className={`${TOOL} ${enabled ? "bg-ink/15" : ""}`}
    >
      <Icon name="speaker" />
    </button>
  );
}
