// Pull one JSON value out of model text. CLI models may add prose around it or wrap it
// in a ``` fence. Returns undefined when no JSON value parses.

/** First balanced {...} or [...] starting at `from`, respecting strings. */
function balanced(text, from) {
  const open = text[from],
    close = open === '{' ? '}' : ']';
  let depth = 0,
    inString = false;
  for (let i = from; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (ch === '\\') i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === open) depth++;
    else if (ch === close && --depth === 0) return text.slice(from, i + 1);
  }
  return undefined;
}

function tryParse(text) {
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/**
 * @param {string} raw
 * @returns {unknown | undefined}
 */
function extractJson(raw) {
  const text = String(raw ?? '').trim();
  const whole = tryParse(text);
  if (whole.ok) return whole.value;
  // Fenced blocks, last one first: models usually put the answer at the end.
  const fences = [...text.matchAll(/```(?:json)?[ \t]*\r?\n([\s\S]*?)```/g)].map((m) => m[1].trim());
  for (const body of fences.reverse()) {
    const r = tryParse(body);
    if (r.ok) return r.value;
  }
  // Otherwise the first balanced object or array that parses.
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{' && text[i] !== '[') continue;
    const candidate = balanced(text, i);
    if (!candidate) continue;
    const r = tryParse(candidate);
    if (r.ok) return r.value;
  }
  return undefined;
}

module.exports = { extractJson };
