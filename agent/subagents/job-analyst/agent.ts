import { defineAgent } from "eve";
import { CONTEXT_WINDOW_TOKENS, resolveModel } from "../../lib/model";

export default defineAgent({
  description:
    "Reads a job listing and returns a structured role profile: title, seniority, department, location, responsibilities, requirements, skills, hiring signals and the keywords used to match people to the role.",
  model: resolveModel(),
  modelContextWindowTokens: CONTEXT_WINDOW_TOKENS,
});
