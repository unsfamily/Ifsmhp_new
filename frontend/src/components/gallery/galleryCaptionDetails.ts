/** Letters/digits only, lowercased — ignores punctuation and spacing differences. */
function alnum(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

/** True when two name tokens are the same or a near spelling variant. */
function tokensMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 2) return false;
  if (a.startsWith(b) || b.startsWith(a)) return true;
  const [longer, shorter] = a.length >= b.length ? [a, b] : [b, a];
  let skips = 0;
  let i = 0;
  let j = 0;
  for (; i < longer.length && j < shorter.length; i += 1) {
    if (longer[i] === shorter[j]) {
      j += 1;
    } else {
      skips += 1;
      if (skips > 2) return false;
    }
  }
  return j === shorter.length && skips + (longer.length - i) <= 2;
}

function takeMatchingTitleIndex(token: string, remaining: string[]): number {
  const exact = remaining.findIndex((tw) => tokensMatch(token, tw));
  if (exact >= 0) return exact;

  // Caption glued initial + surname (P.MOHANAVELU) while title has MOHANAVELU + P
  if (token.length > 2) {
    const glued = remaining.findIndex(
      (tw) => tw.length > 2 && (token.endsWith(tw) || tw.endsWith(token) || tokensMatch(token.slice(1), tw)),
    );
    if (glued >= 0) return glued;
  }

  return -1;
}

/**
 * Returns caption text with a leading name that duplicates the title removed.
 * Title stays the name; caption should show only the remaining details.
 */
export function galleryCaptionDetails(title: string, caption: string): string {
  const name = title.trim();
  const text = caption.trim();
  if (!name || !text) return text;

  const lowerName = name.toLowerCase();
  const lowerText = text.toLowerCase();
  if (lowerText.startsWith(lowerName)) {
    return text.slice(name.length).replace(/^[\s,.\-–—:;/|]+/u, '').trim();
  }

  const nameKey = alnum(name);
  const textKey = alnum(text);
  if (nameKey && textKey.startsWith(nameKey) && nameKey.length >= 6) {
    let consumed = 0;
    let matched = 0;
    while (consumed < text.length && matched < nameKey.length) {
      if (/[a-z0-9]/i.test(text[consumed]!)) matched += 1;
      consumed += 1;
    }
    return text.slice(consumed).replace(/^[\s,.\-–—:;/|]+/u, '').trim();
  }

  const remaining = name.split(/\s+/).map((part) => alnum(part)).filter(Boolean);
  if (remaining.length === 0) return text;

  const parts = text.split(/(\s+)/);
  let partIdx = 0;
  let matchedAny = false;

  while (partIdx < parts.length && remaining.length > 0) {
    const part = parts[partIdx]!;
    if (/^\s+$/.test(part)) {
      partIdx += 1;
      continue;
    }
    const token = alnum(part);
    if (!token) {
      partIdx += 1;
      continue;
    }

    const hit = takeMatchingTitleIndex(token, remaining);
    if (hit >= 0) {
      // If caption used a glued initial+surname, also drop a leftover single-letter title initial
      const matchedTitle = remaining[hit]!;
      remaining.splice(hit, 1);
      if (token.length > matchedTitle.length) {
        const initial = token.slice(0, token.length - matchedTitle.length);
        const initialHit = remaining.findIndex((tw) => tw.length <= 2 && (tw === initial || initial.startsWith(tw)));
        if (initialHit >= 0) remaining.splice(initialHit, 1);
      }
      matchedAny = true;
      partIdx += 1;
      continue;
    }

    // Title token split across caption words (RAVIKUMAR → RAVI KUMAR)
    const splitHit = remaining.findIndex((tw) => tw.length > 3 && tw.startsWith(token));
    if (splitHit >= 0) {
      const target = remaining[splitHit]!;
      let built = token;
      let lookAhead = partIdx + 1;
      while (lookAhead < parts.length && built.length < target.length) {
        const next = parts[lookAhead]!;
        if (/^\s+$/.test(next)) {
          lookAhead += 1;
          continue;
        }
        const nextToken = alnum(next);
        if (!nextToken) {
          lookAhead += 1;
          continue;
        }
        if (!target.startsWith(built + nextToken) && !tokensMatch(built + nextToken, target)) break;
        built += nextToken;
        lookAhead += 1;
        if (tokensMatch(built, target)) break;
      }
      if (tokensMatch(built, target)) {
        remaining.splice(splitHit, 1);
        partIdx = lookAhead;
        matchedAny = true;
        continue;
      }
    }

    break;
  }

  if (!matchedAny) return text;
  // Ignore leftover honorifics/initials that caption ordered differently
  const leftoverSignificant = remaining.filter((tw) => tw.length > 2);
  if (leftoverSignificant.length > 0) return text;

  return parts.slice(partIdx).join('').replace(/^[\s,.\-–—:;/|]+/u, '').trim();
}
