/**
 * Minimal DeepSeek chat client (OpenAI-compatible API). Every AI call in
 * UniTrack goes through here, so the model or provider can be swapped in one place.
 */

export const DEEPSEEK_MODEL = "deepseek-flash";
const BASE_URL = "https://api.deepseek.com";

export type ChatUsage = {
  promptTokens: number;
  completionTokens: number;
  cacheHitTokens: number;
};

export type ChatJsonResult = { content: string; usage: ChatUsage };

export type ChatJsonRequest = {
  system: string;
  user: string;
  maxTokens?: number;
  /** Thinking costs more output tokens; extraction from a page doesn't need it. */
  thinking?: boolean;
};

export type ChatJson = (request: ChatJsonRequest) => Promise<ChatJsonResult>;

type ChatCompletionResponse = {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number };
  error?: { message?: string };
};

export class DeepseekError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "DeepseekError";
  }
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

export function createDeepseekChat(apiKey: string, fetchImpl: typeof fetch = fetch): ChatJson {
  return async ({ system, user, maxTokens = 8000, thinking = false }) => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt > 0) await sleep(2000 * attempt);
      try {
        const response = await fetchImpl(`${BASE_URL}/chat/completions`, {
          method: "POST",
          signal: AbortSignal.timeout(180_000),
          headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: DEEPSEEK_MODEL,
            messages: [
              { role: "system", content: system },
              { role: "user", content: user },
            ],
            response_format: { type: "json_object" },
            thinking: { type: thinking ? "enabled" : "disabled" },
            max_tokens: maxTokens,
            stream: false,
          }),
        });
        const body = (await response.json().catch(() => ({}))) as ChatCompletionResponse;
        if (!response.ok) {
          const error = new DeepseekError(body.error?.message ?? `DeepSeek returned HTTP ${response.status}`, response.status);
          if (RETRYABLE.has(response.status)) {
            lastError = error;
            continue;
          }
          throw error;
        }
        const choice = body.choices?.[0];
        const content = choice?.message?.content ?? "";
        if (!content.trim()) {
          lastError = new DeepseekError("DeepSeek returned an empty answer", response.status);
          continue;
        }
        if (choice?.finish_reason === "length") {
          throw new DeepseekError("DeepSeek's answer was cut off (max_tokens reached)", response.status);
        }
        return {
          content,
          usage: {
            promptTokens: body.usage?.prompt_tokens ?? 0,
            completionTokens: body.usage?.completion_tokens ?? 0,
            cacheHitTokens: body.usage?.prompt_cache_hit_tokens ?? 0,
          },
        };
      } catch (error) {
        if (error instanceof DeepseekError) throw error;
        lastError = error; // network error or timeout: retry
      }
    }
    throw lastError instanceof Error ? lastError : new DeepseekError(String(lastError), null);
  };
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
