/**
 * Text primitives shared by concept resolution and retrieval. Kept free of database
 * and model access so both can be tested without a graph.
 */

export const STOPWORDS: ReadonlySet<string> = new Set([
  "a",
  "an",
  "the",
  "of",
  "and",
  "or",
  "to",
  "in",
  "on",
  "for",
  "with",
  "by",
  "from",
  "at",
  "as",
  "is",
  "are",
  "was",
  "were",
  "be",
  "been",
  "that",
  "this",
  "it",
  "its",
  "into",
  "over",
  "than",
  "what",
  "which",
  "who",
  "how",
  "why",
  "when",
  "where",
  "do",
  "does",
  "did",
  "can",
  "could",
  "should",
  "would",
  "will",
  "i",
  "me",
  "my",
  "you",
  "we",
  "us",
  "about",
  "really",
  "please",
  "teach",
  "learn",
  "understand",
  "tell",
  "more",
  "between",
  "vs",
  "versus",
]);

const VOWELS = new Set(["a", "e", "i", "o", "u"]);

function hasVowel(word: string): boolean {
  for (const letter of word) if (VOWELS.has(letter)) return true;
  return false;
}

/** "boxes" keeps its s-sound and loses "es"; "synapses" only loses the "s". */
function dropPlural(word: string): string {
  if (word.endsWith("ies") || word.endsWith("ied")) return `${word.slice(0, -3)}y`;
  if (!word.endsWith("s") || /(?:ss|us|is)$/.test(word)) return word;
  if (word.endsWith("es")) {
    const base = word.slice(0, -2);
    if (/(?:ss|x|z|ch|sh)$/.test(base)) return base;
  }
  return word.slice(0, -1);
}

function dropVerbSuffix(word: string): string {
  for (const suffix of ["ingly", "ing", "edly", "ed"]) {
    if (!word.endsWith(suffix)) continue;
    const base = word.slice(0, -suffix.length);
    if (base.length < 3 || !hasVowel(base)) return word;
    return base;
  }
  return word;
}

function dropNominalization(word: string): string {
  const match = /^(.*?)(ations?|ions?)$/.exec(word);
  if (!match) return word;
  const [, base, suffix] = match;
  if (!base || base.length < 4 || !hasVowel(base)) return word;
  return suffix.startsWith("at") ? `${base}ate` : base;
}

/**
 * Deterministic stemmer for word forms that actually collide in this domain:
 * plurals, gerunds, and nominalizations, followed by a trailing-e fold so
 * "prune", "pruning" and "pruned" agree. Prefix similarity is handled by
 * `stemsMatch`, not here.
 */
export function stem(token: string): string {
  let word = token;
  word = dropNominalization(word);
  word = dropVerbSuffix(word);
  word = dropPlural(word);
  word = word.replace(/([^aeiou])\1$/, "$1");
  if (word.length > 4 && word.endsWith("e")) word = word.slice(0, -1);
  return word.length >= 3 ? word : token;
}

/** Two stems that share most of a long prefix count as the same token for scoring. */
export function stemsMatch(left: string, right: string): boolean {
  if (left === right) return true;
  const shorter = left.length <= right.length ? left : right;
  const longer = shorter === left ? right : left;
  if (shorter.length < 5) return false;
  let shared = 0;
  while (shared < shorter.length && shorter[shared] === longer[shared]) shared += 1;
  return shared >= 5 && shared / shorter.length >= 0.8;
}

export type Token = { raw: string; stem: string };

/** Content tokens only. Order preserved, duplicates dropped. */
export function tokenize(text: string): Token[] {
  const seen = new Set<string>();
  const tokens: Token[] = [];
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 2 || STOPWORDS.has(raw)) continue;
    const key = stem(raw);
    if (seen.has(key)) continue;
    seen.add(key);
    tokens.push({ raw, stem: key });
  }
  return tokens;
}

/** Stem set, for set arithmetic. */
export function stemSet(text: string): Set<string> {
  return new Set(tokenize(text).map((token) => token.stem));
}

/**
 * A concept name as it should be shown and stored. Snak_case slugs and question
 * forms came from model tool calls and read as debris in the graph view.
 */
export function normalizeConceptName(name: string): string {
  const trimmed = name.replace(/\s+/g, " ").trim().replace(/[?]+$/, "");
  if (trimmed.includes("_")) {
    return trimmed
      .split("_")
      .filter((part) => part.length > 0)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ");
  }
  return trimmed;
}

/**
 * Identity key for a statement. Two concepts with the same key are the same concept, so
 * this must keep every character that can flip a statement's meaning. Math operators,
 * comparison signs and negation are not decoration: stripping them makes "lambda < 0" and
 * "lambda > 0" the same claim, which is the one thing a merge must never do.
 */
export function statementKey(statement: string): string {
  return statement
    .toLowerCase()
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .replace(/[.,;:?"'`\u201c\u201d\u2018\u2019\u2014\u2013]+/g, "")
    .trim();
}

/** The "Teach me this" button sends "Teach me: <name>"; the prefix is not part of the topic. */
export function stripGoalPrefix(goal: string): string {
  return goal.replace(/^\s*(teach me|i want to (learn|understand)|help me (understand|learn))\b[:\s]*/i, "").trim();
}

/**
 * Jaccard overlap of two texts by stem. Used to find candidates for the model to
 * confirm, never to decide identity on its own.
 */
export function overlap(left: string, right: string): number {
  const a = stemSet(left);
  const b = stemSet(right);
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / (a.size + b.size - shared);
}
