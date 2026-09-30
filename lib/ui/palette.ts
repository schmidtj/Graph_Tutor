import type { MasteryStatus, PlanNodeStatus } from "@/lib/domain";

export type Tone = MasteryStatus | `plan_${PlanNodeStatus}`;
export type Swatch = { fill: string; border: string; text: string };
export type GraphPalette = {
  tones: Record<Tone, Swatch>;
  edge: string;
  selected: string;
  goal: string;
};

export const MASTERY_STATUSES: readonly MasteryStatus[] = ["unknown", "frontier", "learning", "solid", "decayed"];

export const MASTERY_COPY: Record<MasteryStatus, { label: string; hint: string }> = {
  unknown: { label: "Not seen yet", hint: "Hasn't come up in a lesson or quiz." },
  frontier: { label: "At your edge", hint: "You've met it, but it hasn't clicked yet." },
  learning: { label: "Learning", hint: "Getting there. A few more checks will lock it in." },
  solid: { label: "Solid", hint: "You know this well." },
  decayed: { label: "Needs review", hint: "It's been a while. A quick review will bring it back." },
};

const light: Record<MasteryStatus, Swatch> = {
  unknown: { fill: "#f1f3f7", border: "#c7ccd8", text: "#4a5163" },
  frontier: { fill: "#fdf0d8", border: "#dc9d34", text: "#6a4912" },
  learning: { fill: "#e2ecfc", border: "#6992de", text: "#1f3f7a" },
  solid: { fill: "#dbf2e4", border: "#3da469", text: "#165233" },
  decayed: { fill: "#fbe3e3", border: "#d57477", text: "#782427" },
};

const dark: Record<MasteryStatus, Swatch> = {
  unknown: { fill: "#262a34", border: "#4b5162", text: "#c4c9d6" },
  frontier: { fill: "#3a2e18", border: "#c98f2e", text: "#f3d9a6" },
  learning: { fill: "#1d2a45", border: "#5b86d6", text: "#cadafb" },
  solid: { fill: "#163226", border: "#3c9d66", text: "#bfeccf" },
  decayed: { fill: "#3d2024", border: "#c9676b", text: "#f4c7c8" },
};

export const GRAPH_PALETTES: Record<"light" | "dark", GraphPalette> = {
  light: {
    tones: {
      ...light,
      plan_pending: light.unknown,
      plan_current: { fill: "#e9e9fc", border: "#5a60d0", text: "#2c318e" },
      plan_done: light.solid,
    },
    edge: "#b4bac7",
    selected: "#5a60d0",
    goal: "#5a60d0",
  },
  dark: {
    tones: {
      ...dark,
      plan_pending: dark.unknown,
      plan_current: { fill: "#272a4b", border: "#9097f0", text: "#e0e2ff" },
      plan_done: dark.solid,
    },
    edge: "#535a6c",
    selected: "#9aa2f5",
    goal: "#9aa2f5",
  },
};
