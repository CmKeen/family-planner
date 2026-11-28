import { normalize } from './kosher';

/** Split a pasted list ("un par ligne", or comma/semicolon separated) into dish names. */
export function parseDishList(text: string): string[] {
  return text
    .split(/[\n,;]+/)
    .map((s) => s.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, '').trim())
    .filter(Boolean);
}

const LEADING_ARTICLES = /^(?:(?:des|de la|du|de|le|la|les|un|une)\s+|(?:de l'|l'))/;

/** Loose key for matching free text ("Des lasagnes !") against dish names ("Lasagnes"). */
export function normalizeForMatch(text: string): string {
  return normalize(text)
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(LEADING_ARTICLES, '')
    .trim();
}
