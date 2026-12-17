// The application must never ingest, persist, or serve content from the
// upstream adult catalogue. This is intentionally separate from the upstream
// URL guard: /search and other general endpoints can return adult items.
// We deliberately do not guess that unknown numeric category IDs are adult;
// the reliable signals are an explicit adult flag, an adult category/section,
// an /adult URL segment, or an unambiguously adult title.
const ADULT_CATEGORY_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18|nc-?17|xxx|hentai|jav|onlyfans|pornhub|xvideos|brazzers)\b|(?:^|\s)\+?18\s*\+|\+\s*18(?:\s|$)/i;
const ADULT_TITLE_PATTERN = /\b(?:adult|porn(?:ography)?|erotic(?:a)?|nsfw|r18|nc-?17|hardcore|softcore|xxx|hentai|jav|nude|nudity|onlyfans|pornhub|xvideos|brazzers)\b|(?:^|\s)\+?18\s*\+|\+\s*18(?:\s|$)/i;

type AdultCandidate = {
  category_id?: unknown;
  category_name?: unknown;
  category?: unknown;
  genre?: unknown;
  title?: unknown;
  name?: unknown;
  is_adult?: unknown;
  adult?: unknown;
  source?: unknown;
  section?: unknown;
  endpoint?: unknown;
  url?: unknown;
};

function containsAdultCategory(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value === 'string') {
    const text = value.toLowerCase();
    if (/(?:^|[/_-])adult(?:[/_-]|$)/.test(text)) return true;
    return ADULT_CATEGORY_PATTERN.test(text);
  }
  if (Array.isArray(value)) return value.some(containsAdultCategory);
  return false;
}

function hasAdultTitle(value: unknown): boolean {
  return typeof value === 'string' && ADULT_TITLE_PATTERN.test(value);
}

export function isAdultContent(item: AdultCandidate | Record<string, unknown>): boolean {
  const candidate = item as AdultCandidate;
  if (candidate.is_adult === true || candidate.adult === true) return true;
  return [
    candidate.category_name,
    candidate.category,
    candidate.genre,
    candidate.source,
    candidate.section,
    candidate.endpoint,
    candidate.url,
  ].some(containsAdultCategory) || hasAdultTitle(candidate.title) || hasAdultTitle(candidate.name);
}

export function filterAdultContent<T extends Record<string, unknown>>(items: T[]): T[] {
  return items.filter((item) => !isAdultContent(item));
}

export function isAdultUpstreamUrl(input: string | URL): boolean {
  try {
    const url = typeof input === 'string' ? new URL(input) : input;
    const path = decodeURIComponent(url.pathname).toLowerCase();
    return path === '/adult' || path.startsWith('/adult/') || path.includes('/adult/');
  } catch {
    return /(?:^|\/)adult(?:[/ ?#]|$)/i.test(String(input));
  }
}
