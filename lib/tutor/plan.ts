import type { UIMessageChunk } from "ai";
import {
  ConceptInput,
  PresentPlanInput,
  type Concept,
  type LessonPlan,
  type PlanNode,
  type SessionId,
} from "@/lib/domain";
import { kg } from "@/lib/kg/graph";
import { updateSession } from "@/lib/tutor/store";

/** Used when a plan node names no domain, so a node still lands somewhere sensible. */
const FALLBACK_DOMAIN = "general";

export function draftPlan(input: PresentPlanInput, concepts: Concept[]): LessonPlan {
  return {
    approach: input.approach,
    nodes: input.nodes.map((node, i) => ({ ...node, conceptId: concepts[i].id, status: "pending" })),
    edges: input.edges,
    goalKey: input.goalKey,
    approved: false,
  };
}

export function planIssues(input: PresentPlanInput): string[] {
  const keys = new Set(input.nodes.map((node) => node.key));
  const issues: string[] = [];
  if (keys.size !== input.nodes.length) issues.push("node keys must be unique");
  if (!keys.has(input.goalKey)) issues.push(`goalKey "${input.goalKey}" is not a node key`);
  for (const edge of input.edges) {
    if (!keys.has(edge.from) || !keys.has(edge.to)) issues.push(`edge ${edge.from} -> ${edge.to} references an unknown key`);
  }
  return issues;
}

export function findNode(plan: LessonPlan, key: string): PlanNode {
  const node = plan.nodes.find((n) => n.key === key);
  if (!node) throw new Error(`"${key}" is not a node in the plan. Valid keys: ${plan.nodes.map((n) => n.key).join(", ")}`);
  return node;
}

/** At most one node is current. Starting a node returns the previous current node to pending. */
export function markNode(plan: LessonPlan, key: string, status: "current" | "done"): LessonPlan {
  findNode(plan, key);
  return {
    ...plan,
    nodes: plan.nodes.map((node) => {
      if (node.key === key) return { ...node, status };
      if (status === "current" && node.status === "current") return { ...node, status: "pending" };
      return node;
    }),
  };
}

export function domainOf(input: PresentPlanInput): string {
  const declared = input.nodes.find((node) => node.domain?.trim())?.domain?.trim();
  return declared ?? FALLBACK_DOMAIN;
}

async function storeDraft(sessionId: SessionId, input: PresentPlanInput): Promise<LessonPlan> {
  const domain = domainOf(input);
  const concepts = await kg.resolveConcepts(
    input.nodes.map((node) =>
      ConceptInput.parse({
        name: node.label,
        statement: node.statement,
        kind: node.kind,
        domain: node.domain?.trim() || domain,
      }),
    ),
  );
  const byKey = new Map(input.nodes.map((node, i) => [node.key, concepts[i].id]));
  await kg.addDependencies(
    input.edges.map((edge) => ({ from: byKey.get(edge.from)!, to: byKey.get(edge.to)!, why: edge.why ?? "" })),
  );
  // Best effort by contract: kg.linkToExisting never throws, so a link failure never costs the plan.
  await kg.linkToExisting(concepts);
  const plan = draftPlan(input, concepts);
  updateSession(sessionId, { plan });
  return plan;
}

/**
 * Runs before persistence: a present_plan input is resolved into graph concepts, stored as
 * the session's draft plan, and replaced by that LessonPlan, a superset of the tool input,
 * so the stored part and the browser both carry the plan with concept ids and statuses.
 */
export function draftPlanChunks(sessionId: SessionId): TransformStream<UIMessageChunk, UIMessageChunk> {
  return new TransformStream({
    async transform(chunk, controller) {
      if (chunk.type !== "tool-input-available" || chunk.toolName !== "present_plan") {
        controller.enqueue(chunk);
        return;
      }
      try {
        const plan = await storeDraft(sessionId, PresentPlanInput.parse(chunk.input));
        controller.enqueue({ ...chunk, input: plan });
      } catch (error) {
        controller.enqueue({
          type: "tool-input-error",
          toolCallId: chunk.toolCallId,
          toolName: chunk.toolName,
          input: chunk.input,
          errorText: `The plan could not be stored: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    },
  });
}
