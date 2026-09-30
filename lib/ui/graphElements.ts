import type { ElementDefinition, StylesheetJson } from "cytoscape";
import type { GraphView, LessonPlan, MasteryStatus } from "@/lib/domain";
import type { GraphPalette, Tone } from "@/lib/ui/palette";

const CHAR_WIDTH = 6.6;
const MAX_TEXT_WIDTH = 150;

export function nodeSize(label: string): { w: number; h: number } {
  const textWidth = label.length * CHAR_WIDTH;
  const lines = Math.max(1, Math.ceil(textWidth / MAX_TEXT_WIDTH));
  return { w: Math.round(Math.min(MAX_TEXT_WIDTH, textWidth) + 28), h: 20 + lines * 16 };
}

type Edge = { from: string; to: string };

/** `from` depends on `to`, so arrows run from prerequisite to dependent and the goal lands last. */
function edgeElements(edges: Edge[], nodeIds: Set<string>): ElementDefinition[] {
  return edges
    .filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to))
    .map((e) => ({ group: "edges", data: { id: `${e.to}->${e.from}`, source: e.to, target: e.from } }));
}

export function knowledgeElements(view: GraphView): ElementDefinition[] {
  const ids = new Set<string>(view.nodes.map((n) => n.id));
  return [
    ...view.nodes.map(
      (n): ElementDefinition => ({
        group: "nodes",
        data: { id: n.id, label: n.name, tone: n.status satisfies Tone, ...nodeSize(n.name) },
      }),
    ),
    ...edgeElements(view.edges, ids),
  ];
}

export type PlanShape = Pick<LessonPlan, "nodes" | "edges" | "goalKey">;

export function planElements(plan: PlanShape): ElementDefinition[] {
  const keys = new Set(plan.nodes.map((n) => n.key));
  return [
    ...plan.nodes.map((n): ElementDefinition => {
      const label = n.status === "done" ? `✓ ${n.label}` : n.label;
      return {
        group: "nodes",
        data: { id: n.key, label, tone: `plan_${n.status}` satisfies Tone, goal: n.key === plan.goalKey, ...nodeSize(label) },
      };
    }),
    ...edgeElements(plan.edges, keys),
  ];
}

export function graphStylesheet(p: GraphPalette): StylesheetJson {
  const toneRules = (Object.entries(p.tones) as [Tone, GraphPalette["tones"][Tone]][]).map(([tone, s]) => ({
    selector: `node[tone = "${tone}"]`,
    style: { "background-color": s.fill, "border-color": s.border, color: s.text },
  }));
  return [
    {
      selector: "node",
      style: {
        shape: "round-rectangle",
        label: "data(label)",
        width: "data(w)",
        height: "data(h)",
        "border-width": 1.5,
        "font-family": "ui-sans-serif, system-ui, sans-serif",
        "font-size": 11,
        "font-weight": 500,
        "text-valign": "center",
        "text-halign": "center",
        "text-wrap": "wrap",
        "text-max-width": `${MAX_TEXT_WIDTH}px`,
        "transition-property": "background-color, border-color, border-width",
        "transition-duration": 200,
      },
    },
    ...toneRules,
    { selector: "node[?goal]", style: { "border-width": 5, "border-style": "double", "border-color": p.goal, "font-weight": 700 } },
    { selector: 'node[tone = "plan_current"]', style: { "border-width": 2.5 } },
    { selector: "node.selected", style: { "border-width": 3, "border-color": p.selected, "overlay-color": p.selected, "overlay-opacity": 0.08, "overlay-padding": 5 } },
    { selector: "node.dimmed", style: { opacity: 0.35 } },
    {
      selector: "edge",
      style: {
        width: 1.5,
        "curve-style": "bezier",
        "line-color": p.edge,
        "target-arrow-color": p.edge,
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.8,
      },
    },
  ];
}

export function countByStatus(view: GraphView): Record<MasteryStatus, number> {
  const counts: Record<MasteryStatus, number> = { unknown: 0, frontier: 0, learning: 0, solid: 0, decayed: 0 };
  for (const n of view.nodes) counts[n.status] += 1;
  return counts;
}

export type GraphFilter = { query: string; domain: string | null; statuses: readonly MasteryStatus[] };

/** Keeps nodes matching every active filter, and only the edges between kept nodes. */
export function filterGraph(view: GraphView, f: GraphFilter): GraphView {
  const q = f.query.trim().toLowerCase();
  const nodes = view.nodes.filter(
    (n) =>
      (f.domain === null || n.domain === f.domain) &&
      (f.statuses.length === 0 || f.statuses.includes(n.status)) &&
      (q === "" || n.name.toLowerCase().includes(q) || n.aliases.some((a) => a.toLowerCase().includes(q))),
  );
  const ids = new Set<string>(nodes.map((n) => n.id));
  return { nodes, edges: view.edges.filter((e) => ids.has(e.from) && ids.has(e.to)) };
}
