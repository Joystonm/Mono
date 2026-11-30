import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { loadEnv } from "./env";

loadEnv();

/**
 * Model selection for every Mono agent.
 *
 * Two supported routes:
 *  - a MiniMax API key (MiniMax exposes an OpenAI-compatible endpoint), or
 *  - an AI Gateway model id, which needs `eve login` / AI Gateway credits.
 *
 * `MONO_GATEWAY_MODEL` always wins when it is set, so an operator can point
 * Mono at any Gateway model without touching code.
 */

/**
 * Context window, in tokens.
 *
 * eve reads this from the AI Gateway catalog for Gateway models, but a custom
 * provider (MiniMax) has no catalog entry — so we declare it. eve uses it to
 * decide when to compact a conversation.
 *
 * MiniMax's current text models accept a 1M-token window. Mono declares a
 * smaller budget on purpose: a research run is tool-heavy and long, and
 * compacting at ~170k tokens is far cheaper than carrying a million-token
 * transcript through every turn. Raise it with `MONO_CONTEXT_WINDOW_TOKENS`.
 */
export const CONTEXT_WINDOW_TOKENS = Number(
  process.env.MONO_CONTEXT_WINDOW_TOKENS?.trim() || 200_000,
);

export function resolveModel(): string | ReturnType<ReturnType<typeof createOpenAICompatible>> {
  const gateway = process.env.MONO_GATEWAY_MODEL?.trim();
  if (gateway) return gateway;

  const key = process.env.MINIMAX_API_KEY?.trim();
  if (key) {
    const minimax = createOpenAICompatible({
      name: "minimax",
      baseURL: process.env.MINIMAX_BASE_URL?.trim() || "https://api.minimax.io/v1",
      apiKey: key,
    });
    return minimax(process.env.MINIMAX_MODEL?.trim() || "MiniMax-M3.1-Flash");
  }

  // No credentials configured: fall back to an AI Gateway model id so the
  // agent still boots and the operator only has to run `eve login` to activate
  // it. Mono's own research tools work either way — only the reasoning model
  // changes.
  return "anthropic/claude-sonnet-4.6";
}
