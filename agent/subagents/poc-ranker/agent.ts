import { defineAgent } from "eve";
import { CONTEXT_WINDOW_TOKENS, resolveModel } from "../../lib/model";

export default defineAgent({
  description:
    "Ranks discovered contacts by how likely they are to be the right point of contact for a specific job, scoring each person 0-100 and explaining the reasoning.",
  model: resolveModel(),
  modelContextWindowTokens: CONTEXT_WINDOW_TOKENS,
});
