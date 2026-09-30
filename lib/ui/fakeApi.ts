import type { GradeQuizBody, ReviewNext, SessionSummary } from "@/lib/api-types";
import type { ConceptDetail, Settings } from "@/lib/domain";
import {
  fixtureConceptDetail,
  fixtureGrade,
  fixtureGraph,
  fixtureModels,
  fixtureQuizzes,
  fixtureReviewStats,
  fixtureSessions,
  fixtureSettings,
} from "@/lib/ui/fixtures";

const REVIEW_QUEUE = [
  { concept: fixtureGraph.nodes[3], quiz: fixtureQuizzes.limit },
  { concept: fixtureGraph.nodes[2], quiz: fixtureQuizzes.slope },
  { concept: fixtureGraph.nodes[1], quiz: fixtureQuizzes.lines },
];

export function conceptDetailFor(id: string): ConceptDetail | null {
  const node = fixtureGraph.nodes.find((n) => n.id === id);
  if (!node) return null;
  const byId = (cid: string) => fixtureGraph.nodes.find((n) => n.id === cid)!;
  return {
    ...fixtureConceptDetail,
    ...node,
    dependsOn: fixtureGraph.edges.filter((e) => e.from === id).map((e) => byId(e.to)),
    dependents: fixtureGraph.edges.filter((e) => e.to === id).map((e) => byId(e.from)),
  };
}

type Handler = (body: unknown, match: RegExpMatchArray) => unknown;

/** A stateful in-memory stand-in for the app's `/api/*` routes, answering from fixtures. */
export function createFakeApi() {
  let reviewIndex = 0;
  let settings: Settings = fixtureSettings;

  const routes: [string, RegExp, Handler][] = [
    ["GET", /^\/api\/sessions$/, () => fixtureSessions],
    ["POST", /^\/api\/sessions$/, (body) => ({ ...fixtureSessions[0], goal: (body as { goal: string }).goal }) satisfies SessionSummary],
    ["GET", /^\/api\/review\/stats$/, () => ({ ...fixtureReviewStats, dueCount: REVIEW_QUEUE.length - reviewIndex })],
    ["GET", /^\/api\/graph$/, () => fixtureGraph],
    ["GET", /^\/api\/concepts\/([^/]+)$/, (_, m) => conceptDetailFor(decodeURIComponent(m[1]))],
    [
      "GET",
      /^\/api\/review\/next$/,
      (): ReviewNext => {
        const next = REVIEW_QUEUE[reviewIndex];
        return next ? { done: false, dueCount: REVIEW_QUEUE.length - reviewIndex, ...next } : { done: true, dueCount: 0 };
      },
    ],
    [
      "POST",
      /^\/api\/quiz\/grade$/,
      (body) => {
        reviewIndex += 1;
        const { quizId, ...answer } = body as GradeQuizBody;
        return fixtureGrade(quizId, answer);
      },
    ],
    ["GET", /^\/api\/settings$/, () => settings],
    ["PUT", /^\/api\/settings$/, (body) => (settings = body as Settings)],
    ["GET", /^\/api\/models$/, () => fixtureModels],
  ];

  return async function handle(method: string, path: string, body: unknown): Promise<Response | null> {
    for (const [m, pattern, handler] of routes) {
      const match = path.match(pattern);
      if (m !== method || !match) continue;
      const result = handler(body, match);
      await new Promise((r) => setTimeout(r, 350));
      return result === null ? new Response("not found", { status: 404 }) : Response.json(result);
    }
    return null;
  };
}
