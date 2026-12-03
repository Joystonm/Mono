import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { loadEnv } from "./env";

loadEnv();

/**
 * Which model Mono's agents talk to.
 *
 * The deployed app runs on **Netlify AI Gateway**: Netlify injects
 * `OPENAI_BASE_URL` and `OPENAI_API_KEY` (or the explicit
 * `NETLIFY_AI_GATEWAY_URL` / `NETLIFY_AI_GATEWAY_KEY` pair) and every model
 * call goes through the gateway, which fronts Anthropic, OpenAI, Gemini, Meta
 * and — through OpenRouter — MiniMax.
 *
 * A gateway model id is either a bare id for a directly served model
 * (`claude-sonnet-5-5`, `gpt-4.1-mini`) or `provider/model` for one served by
 * OpenRouter (`minimax/minimax-m3.1-flash`).
 *
 * Locally there is no gateway, so Mono talks to MiniMax directly — MiniMax
 * exposes an OpenAI-compatible endpoint and the operator supplies the key.
 *
 * A base URL and key the operator set themselves are never overridden:
 * Netlify leaves them alone, and Mono leaves them alone too.
 */

export type ModelRoute = "netlify-ai-gateway" | "minimax" | "openai-compatible";

export interface ModelCandidate {
  route: ModelRoute;
  modelId: string;
  model: LanguageModel;
  /** How the model is described in the dashboard and the run log. */
  label: string;
}

export interface ResolvedModel {
  primary: ModelCandidate;
  /** Tried in order when a model is unavailable or refuses the request. */
  candidates: ModelCandidate[];
}

function env(key: string): string | undefined {
  const value = process.env[key]?.trim();
  return value && value.length > 0 ? value : undefined;
}

/**
 * Normalises a base URL to the root the OpenAI-compatible client appends
 * `/chat/completions` to.
 *
 * Netlify documents the gateway as `POST {OPENAI_BASE_URL}/v1/chat/completions`
 * while injecting a value that may or may not already end in `/v1`, and
 * MiniMax's base URL does end in `/v1`. Stripping the suffix and putting it
 * back makes every base URL behave the same way.
 */
export function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  return trimmed.endsWith("/v1") ? trimmed : `${trimmed}/v1`;
}

/** True when a base URL points at Netlify's own gateway. */
function isGatewayUrl(url: string): boolean {
  return /netlify/i.test(url);
}

/**
 * The gateway, when there is one.
 *
 * `OPENAI_BASE_URL` is preferred when it points at the gateway, because that
 * is the endpoint the OpenAI-compatible client is meant to talk to. Otherwise
 * the explicit `NETLIFY_AI_GATEWAY_URL` pair is used — Netlify always
 * injects it and it never collides with an operator's own settings.
 */
function gatewayCandidate(): ModelCandidate | null {
  const openaiBase = env("OPENAI_BASE_URL");
  const gatewayUrl = env("NETLIFY_AI_GATEWAY_URL");
  const key = env("NETLIFY_AI_GATEWAY_KEY") ?? (isGatewayUrl(openaiBase ?? "") ? env("OPENAI_API_KEY") : undefined);
  if (!key) return null;

  const base = openaiBase && isGatewayUrl(openaiBase) ? openaiBase : gatewayUrl;
  if (!base) return null;

  const modelId = env("MONO_MODEL") ?? env("MONO_GATEWAY_MODEL") ?? defaultGatewayModel();
  const provider = createOpenAICompatible({
    name: "netlify-ai-gateway",
    baseURL: normalizeBaseUrl(base),
    apiKey: key,
  });

  return {
    route: "netlify-ai-gateway",
    modelId,
    model: provider(modelId),
    label: `Netlify AI Gateway · ${modelId}`,
  };
}

/**
 * The default gateway model.
 *
 * MiniMax is served through the gateway via OpenRouter, which keeps the
 * operator's model choice and the Netlify primitive in the same place.
 */
function defaultGatewayModel(): string {
  return "minimax/minimax-m3.1-flash";
}

/** MiniMax's own OpenAI-compatible endpoint — the local route. */
function minimaxCandidate(): ModelCandidate | null {
  const key = env("MINIMAX_API_KEY");
  if (!key) return null;

  const modelId = env("MINIMAX_MODEL") ?? env("MONO_MODEL") ?? "MiniMax-M3.1-Flash";
  const provider = createOpenAICompatible({
    name: "minimax",
    baseURL: normalizeBaseUrl(env("MINIMAX_BASE_URL") ?? "https://api.minimax.io/v1"),
    apiKey: key,
  });

  return {
    route: "minimax",
    modelId,
    model: provider(modelId),
    label: `MiniMax · ${modelId}`,
  };
}

/**
 * An OpenAI-compatible endpoint the operator set themselves.
 *
 * Netlify never overrides these, and neither does Mono: if the base URL is
 * not the gateway, it is the operator's own provider and it wins.
 */
function byoCandidate(): ModelCandidate | null {
  const base = env("OPENAI_BASE_URL");
  const key = env("OPENAI_API_KEY");
  if (!base || !key || isGatewayUrl(base)) return null;

  const modelId = env("MONO_MODEL") ?? env("OPENAI_MODEL");
  if (!modelId) return null;

  const provider = createOpenAICompatible({
    name: "openai-compatible",
    baseURL: normalizeBaseUrl(base),
    apiKey: key,
  });

  return {
    route: "openai-compatible",
    modelId,
    model: provider(modelId),
    label: `${base} · ${modelId}`,
  };
}

/** The models to try, in order, when the first one is not usable. */
function fallbackCandidates(): ModelCandidate[] {
  const out: ModelCandidate[] = [];
  const gateway = gatewayCandidate();

  if (gateway) {
    out.push(gateway);
    // Directly served gateway models, in case the OpenRouter one is missing.
    for (const fallback of ["claude-sonnet-5-5", "gpt-4.1-mini"]) {
      const provider = createOpenAICompatible({
        name: "netlify-ai-gateway",
        baseURL: normalizeBaseUrl(env("OPENAI_BASE_URL") ?? env("NETLIFY_AI_GATEWAY_URL") ?? ""),
        apiKey: env("NETLIFY_AI_GATEWAY_KEY") ?? env("OPENAI_API_KEY") ?? "",
      });
      out.push({
        route: "netlify-ai-gateway",
        modelId: fallback,
        model: provider(fallback),
        label: `Netlify AI Gateway · ${fallback}`,
      });
    }
  }

  const minimax = minimaxCandidate();
  if (minimax && !out.some((candidate) => candidate.route === "minimax")) out.push(minimax);

  return out;
}

/**
 * Picks the model for this run.
 *
 * `MONO_PROVIDER` forces a route (`gateway`, `minimax`, `byo`); otherwise the
 * route is detected: the operator's own endpoint first, then the gateway,
 * then MiniMax.
 */
export function resolveModel(): ResolvedModel {
  const forced = env("MONO_PROVIDER")?.toLowerCase();

  const candidates: ModelCandidate[] = [];
  if (forced === "minimax") {
    const minimax = minimaxCandidate();
    if (minimax) candidates.push(minimax);
  } else if (forced === "byo") {
    const byo = byoCandidate();
    if (byo) candidates.push(byo);
  } else if (forced === "gateway") {
    const gateway = gatewayCandidate();
    if (gateway) candidates.push(gateway);
  } else {
    const byo = byoCandidate();
    if (byo) candidates.push(byo);
    const gateway = gatewayCandidate();
    if (gateway) candidates.push(gateway);
    const minimax = minimaxCandidate();
    if (minimax && !candidates.some((candidate) => candidate.route === "minimax")) {
      candidates.push(minimax);
    }
  }

  for (const candidate of fallbackCandidates()) {
    if (!candidates.some((existing) => existing.route === candidate.route)) {
      candidates.push(candidate);
    }
  }

  const primary = candidates[0];
  if (!primary) {
    throw new Error(
      "Mono has no model to work with. On Netlify the AI Gateway is provided automatically " +
        "(it needs one production deploy and a credit-based plan); locally set MINIMAX_API_KEY " +
        "in .env.local.",
    );
  }

  return { primary, candidates };
}

/** A one-line description of the model in use, for the run log. */
export function describeModel(): string {
  try {
    return resolveModel().primary.label;
  } catch {
    return "no model configured";
  }
}
