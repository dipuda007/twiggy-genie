/** Language model providers, tried in this order. All speak the OpenAI chat completions format. */

export type Provider = { name: string; url: string; key: string; model: string };

type Known = { name: string; url: string; keys: string[]; modelEnv: string; defaultModel: string };

/**
 * Endpoints, checked on 2026-12-22:
 *   https://aistudio.google.com/docs/openai
 *   https://console.groq.com/docs/openai
 *   https://openrouter.ai/docs/api-reference/overview
 *   https://vercel.com/docs/ai-gateway/openai-compat
 */
const KNOWN: Known[] = [
  {
    name: "gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    keys: ["GEMINI_API_KEY"],
    modelEnv: "GEMINI_MODEL",
    defaultModel: "gemini-3.5-flash-lite",
  },
  {
    // The free tier counts requests per model, so a second model still answers after an HTTP 429.
    name: "gemini-backup",
    url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    keys: ["GEMINI_API_KEY"],
    modelEnv: "GEMINI_BACKUP_MODEL",
    defaultModel: "gemini-3.1-flash-lite",
  },
  {
    name: "groq",
    url: "https://api.groq.com/openai/v1/chat/completions",
    keys: ["GROQ_API_KEY"],
    modelEnv: "GROQ_MODEL",
    defaultModel: "openai/gpt-oss-120b",
  },
  {
    name: "openrouter",
    url: "https://openrouter.ai/api/v1/chat/completions",
    keys: ["OPENROUTER_API_KEY"],
    modelEnv: "OPENROUTER_MODEL",
    defaultModel: "z-ai/glm-5.3:free",
  },
  {
    name: "vercel",
    url: "https://ai-gateway.vercel.sh/v1/chat/completions",
    keys: ["AI_GATEWAY_API_KEY", "VERCEL_OIDC_TOKEN"],
    modelEnv: "AI_GATEWAY_MODEL",
    defaultModel: "openai/gpt-oss-120b",
  },
];

export function configuredProviders(env: Record<string, string | undefined> = process.env): Provider[] {
  return KNOWN.flatMap(({ name, url, keys, modelEnv, defaultModel }) => {
    const key = keys.map((k) => env[k]).find(Boolean);
    return key ? [{ name, url, key, model: env[modelEnv] || defaultModel }] : [];
  });
}

/** Label shown to the user before a turn starts. */
export function plannedEngine(): string {
  return configuredProviders()[0]?.model ?? "rules";
}

/**
 * US dollars per million tokens at list price, checked on 2026-12-22. Free tiers cost nothing
 * in practice, so this is what the same traffic would cost on a paid plan.
 *   https://ai.google.dev/gemini-api/docs/pricing
 *   https://console.groq.com/docs/models
 *   https://openrouter.ai/api/v1/models
 *   https://ai-gateway.vercel.sh/v1/models
 */
const PRICES: Record<string, { input: number; output: number }> = {
  "gemini:gemini-3.5-flash-lite": { input: 0.3, output: 2.5 },
  "gemini-backup:gemini-3.1-flash-lite": { input: 0.25, output: 1.5 },
  "groq:openai/gpt-oss-120b": { input: 0.33, output: 0.71 },
  "openrouter:z-ai/glm-5.3:free": { input: 0, output: 0 },
  "vercel:openai/gpt-oss-120b": { input: 0.1, output: 0.5 },
};

/** Null when the model was changed through the environment and we do not know its price. */
export function costUsd(provider: Provider, promptTokens: number, completionTokens: number): number | null {
  const price = PRICES[`${provider.name}:${provider.model}`];
  return price ? (promptTokens * price.input + completionTokens * price.output) / 1_000_000 : null;
}
