/**
 * Pure ranking of graph concepts against a free-text query. No database and no model,
 * so the ranking can be tested directly and used as the deterministic fallback when
 * the model rerank returns nothing.
 *
 * The defect this replaces: the old seed rule required every query token to appear as
 * a literal substring of one concept, so "Understand eigenvalues and eigenvectors"
 * matched nothing.
 */
import { stemSet, stemsMatch, stripGoalPrefix, tokenize, type Token } from "@/lib/kg/text";

/** The fields scoring needs. Kept structural so callers can pass rows or domain models. */
export type Scorable = {
  id: string;
  name: string;
  statement: string;
  domain: string;
  aliases: readonly string[];
};

export type MatchField = "name" | "alias" | "domain" | "statement";

export type Match = { query: string; field: MatchField; exact: boolean };

export type Scored<T extends Scorable = Scorable> = {
  concept: T;
  score: number;
  matches: Match[];
  /** True when a query token of at least STRONG_TOKEN_LENGTH matched. */
  strong: boolean;
};

const WEIGHTS: Record<MatchField, number> = { name: 6, alias: 5, domain: 2, statement: 1 };
/** A token this long is specific enough to seed a lookup on its own. */
const STRONG_TOKEN_LENGTH = 5;
const STRONG_TOKEN_BONUS = 4;
const NEAR_MISS_FACTOR = 0.5;

type Field = { field: MatchField; stems: Set<string>; weight: number };

function fieldsOf(concept: Scorable): Field[] {
  const build = (field: MatchField, text: string): Field => ({
    field,
    stems: stemSet(text),
    weight: WEIGHTS[field],
  });
  return [
    build("name", concept.name),
    ...concept.aliases.map((alias) => build("alias", alias)),
    build("domain", concept.domain),
    build("statement", concept.statement),
  ];
}

/** Best credit a single query token can earn across the concept's fields. */
function creditFor(queryToken: Token, fields: readonly Field[]): { credit: number; field: MatchField; exact: boolean } | null {
  let best: { credit: number; field: MatchField; exact: boolean } | null = null;
  for (const field of fields) {
    for (const candidate of field.stems) {
      let credit = 0;
      if (candidate === queryToken.stem) credit = field.weight;
      else if (stemsMatch(candidate, queryToken.stem)) credit = field.weight * NEAR_MISS_FACTOR;
      if (credit > 0 && (best === null || credit > best.credit)) {
        best = { credit, field: field.field, exact: candidate === queryToken.stem };
      }
    }
  }
  return best;
}

/**
 * Score one concept against query tokens. A concept that matches nothing scores zero,
 * so callers filter with a single comparison.
 */
export function scoreConcept(queryTokens: readonly Token[], concept: Scorable): Scored<typeof concept> {
  if (queryTokens.length === 0) return { concept, score: 0, matches: [], strong: false };
  const fields = fieldsOf(concept);
  const matches: Match[] = [];
  let score = 0;

  for (const queryToken of queryTokens) {
    const hit = creditFor(queryToken, fields);
    if (!hit) continue;
    score += hit.credit;
    matches.push({ query: queryToken.raw, field: hit.field, exact: hit.exact });
  }

  const strong = matches.some((match) => match.query.length >= STRONG_TOKEN_LENGTH);
  if (strong) score += STRONG_TOKEN_BONUS;
  return { concept, score, matches, strong };
}

/**
 * Rank every candidate. Concepts matching at least one token are kept, strongest first.
 * Ties break on name so the order is stable across runs.
 */
export function rankConcepts<T extends Scorable>(query: string, concepts: readonly T[]): Scored<T>[] {
  const tokens = tokenize(stripGoalPrefix(query));
  if (tokens.length === 0) return [];

  const ranked: Scored<T>[] = [];
  for (const concept of concepts) {
    const scored = scoreConcept(tokens, concept);
    if (scored.score > 0) ranked.push({ ...scored, concept });
  }
  return ranked.sort((a, b) => b.score - a.score || a.concept.name.localeCompare(b.concept.name));
}

/** Exact name or alias match, ignoring case and punctuation. The deterministic fast path. */
export function findExactMatch<T extends Scorable>(query: string, concepts: readonly T[]): T | undefined {
  const cleaned = stripGoalPrefix(query).toLowerCase().replace(/\s+/g, " ").trim();
  if (cleaned === "") return undefined;
  return concepts.find(
    (concept) =>
      concept.name.toLowerCase() === cleaned ||
      concept.aliases.some((alias) => alias.toLowerCase() === cleaned),
  );
}

/**
 * Candidate selection for the model rerank: exact match first, then ranked, capped.
 * Returning a non-empty list is what lets the rerank see anything at all.
 */
export function selectCandidates<T extends Scorable>(
  query: string,
  concepts: readonly T[],
  options: { limit: number },
): T[] {
  const exact = findExactMatch(query, concepts);
  const ranked = rankConcepts(query, concepts).map((entry) => entry.concept);
  const ordered = exact ? [exact, ...ranked.filter((concept) => concept.id !== exact.id)] : ranked;
  return ordered.slice(0, Math.max(1, options.limit));
}
