/**
 * Tolerant JSON extraction.
 *
 * Every Mono specialist is asked for one JSON object and nothing else, but
 * models wrap it in prose or a code fence often enough that a strict parse
 * would throw away a good answer. This finds the first balanced object in a
 * blob of text and parses that.
 */

export function extractJson<T = unknown>(text: string): T | null {
  const trimmed = (text ?? "").trim();
  if (!trimmed) return null;

  const fenced = trimmed.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  const candidates = [fenced?.[1], trimmed].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    const parsed = tryParse(candidate);
    if (parsed) return parsed as T;
  }
  return null;
}

function tryParse(text: string): unknown | null {
  const start = text.indexOf("{");
  if (start === -1) return null;

  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === "{") {
      depth += 1;
      continue;
    }
    if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(text.slice(start, index + 1));
        } catch {
          return null;
        }
      }
    }
  }

  return null;
}
