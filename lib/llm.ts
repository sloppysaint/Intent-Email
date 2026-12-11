import "server-only";
import { logger } from "./logger";

// Provider-agnostic, OpenAI-compatible chat client. The app never *requires* it:
// every caller has a rules-based fallback. Configure one of:
//   GROQ_API_KEY        (default model: openai/gpt-oss-20b)
//   OPENROUTER_API_KEY  (default model: openai/gpt-oss-20b)
//   OPENAI_API_KEY      (default model: gpt-4o-mini)
// and optionally LLM_MODEL to override the model.

interface Provider {
  name: string;
  url: string;
  key: string;
  model: string;
  extra?: Record<string, unknown>;
}

function provider(): Provider | null {
  const model = process.env.LLM_MODEL;
  if (process.env.GROQ_API_KEY) {
    return {
      name: "groq",
      url: "https://api.groq.com/openai/v1/chat/completions",
      key: process.env.GROQ_API_KEY,
      model: model || "openai/gpt-oss-20b",
      extra: { reasoning_effort: "low" },
    };
  }
  if (process.env.OPENROUTER_API_KEY) {
    return {
      name: "openrouter",
      url: "https://openrouter.ai/api/v1/chat/completions",
      key: process.env.OPENROUTER_API_KEY,
      model: model || "openai/gpt-oss-20b",
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      name: "openai",
      url: "https://api.openai.com/v1/chat/completions",
      key: process.env.OPENAI_API_KEY,
      model: model || "gpt-4o-mini",
    };
  }
  return null;
}

export function llmAvailable(): boolean {
  return provider() !== null && process.env.DISABLE_LLM !== "true";
}

// After a rate-limit or auth failure, stop calling the provider for a while so a
// sync of 100 emails degrades to rules instantly instead of failing 100 times.
let pausedUntil = 0;

export async function chatJSON<T>(system: string, user: string, opts: { maxTokens?: number; timeoutMs?: number } = {}): Promise<T | null> {
  const p = provider();
  if (!p || process.env.DISABLE_LLM === "true" || Date.now() < pausedUntil) return null;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20000);
  try {
    const res = await fetch(p.url, {
      method: "POST",
      signal: ctrl.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${p.key}`,
        ...(p.name === "openrouter" ? { "X-Title": "Intent Email" } : {}),
      },
      body: JSON.stringify({
        model: p.model,
        temperature: 0,
        max_tokens: opts.maxTokens ?? 500,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        ...p.extra,
      }),
    });
    if (!res.ok) {
      if (res.status === 429 || res.status === 401 || res.status === 402 || res.status === 403) {
        const retry = Number(res.headers.get("retry-after")) || 60;
        pausedUntil = Date.now() + (res.status === 429 ? retry : 600) * 1000;
      }
      logger.warn(`LLM ${p.name} returned ${res.status}; falling back to rules`);
      return null;
    }
    const data = await res.json();
    const content: string = data?.choices?.[0]?.message?.content ?? "";
    const json = content.match(/\{[\s\S]*\}/)?.[0];
    return json ? (JSON.parse(json) as T) : null;
  } catch (err) {
    logger.warn("LLM call failed; falling back to rules", err instanceof Error ? err.message : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
