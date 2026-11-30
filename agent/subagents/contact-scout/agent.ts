import { defineAgent } from "eve";
import { CONTEXT_WINDOW_TOKENS, resolveModel } from "../../lib/model";

export default defineAgent({
  description:
    "Discovers publicly available professional contacts for a company: names, titles, work email addresses, departments, the page each address was found on, and verification status and confidence for every address.",
  model: resolveModel(),
  modelContextWindowTokens: CONTEXT_WINDOW_TOKENS,
});
