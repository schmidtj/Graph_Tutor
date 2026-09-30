import type { ConceptState, Confidence } from "@/lib/domain";

const PRIOR = 0.3;
const P_SLIP = 0.1;
const P_LEARN = 0.15;
const MIN_MASTERY = 0.001;
const MAX_MASTERY = 0.999;

export type Evidence = {
  correct: boolean;
  dontKnow: boolean;
  optionCount: number;
  confidence: Confidence | null;
};

function clamp(mastery: number): number {
  return Math.min(MAX_MASTERY, Math.max(MIN_MASTERY, mastery));
}

export function applyEvidence(state: ConceptState, evidence: Evidence): ConceptState {
  const showedKnowledge = evidence.correct && !evidence.dontKnow;
  if (!evidence.dontKnow && evidence.optionCount < 1) {
    throw new Error("optionCount must be at least 1");
  }

  const prior = state.evidenceCount === 0 ? PRIOR : state.mastery;
  let pGuess = evidence.dontKnow ? 0 : 1 / evidence.optionCount;
  if (showedKnowledge && evidence.confidence === "guessing") pGuess = 0.5;

  const pObsGivenKnow = showedKnowledge ? 1 - P_SLIP : P_SLIP;
  const pObsGivenNot = showedKnowledge ? pGuess : 1 - pGuess;
  const numer = pObsGivenKnow * prior;
  const denom = numer + pObsGivenNot * (1 - prior);
  let mastery = denom === 0 ? prior : numer / denom;
  if (showedKnowledge) mastery = mastery + (1 - mastery) * P_LEARN;

  return {
    conceptId: state.conceptId,
    mastery: clamp(mastery),
    evidenceCount: state.evidenceCount + 1,
    lastEvidenceAt: Date.now(),
    retrievability: state.retrievability,
  };
}
