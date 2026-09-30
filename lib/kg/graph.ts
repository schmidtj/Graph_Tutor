import type { KnowledgeGraph } from "@/lib/domain";

function notImplemented(): never {
  throw new Error("not implemented");
}

export const kg: KnowledgeGraph = {
  resolveConcepts: notImplemented,
  addDependencies: notImplemented,
  recordMisconception: notImplemented,
  linkSession: notImplemented,
  learnerContext: notImplemented,
  subgraph: notImplemented,
  fullGraph: notImplemented,
  conceptDetail: notImplemented,
  dependentsOf: notImplemented,
};
