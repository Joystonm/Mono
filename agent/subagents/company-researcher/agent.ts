import { defineAgent } from "eve";
import { CONTEXT_WINDOW_TOKENS, resolveModel } from "../../lib/model";

export default defineAgent({
  description:
    "Researches a company from its public website and authoritative public sources: what it does, industry, headcount, headquarters, funding, products, tech stack, who is hiring, and the source URL behind every fact.",
  model: resolveModel(),
  modelContextWindowTokens: CONTEXT_WINDOW_TOKENS,
});
