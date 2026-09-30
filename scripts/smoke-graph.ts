import fs from "node:fs";

const dataDir = process.env.DATA_DIR ?? "./data-dev-graph";
fs.rmSync(dataDir, { recursive: true, force: true });
process.env.DATA_DIR = dataDir;

const { eq } = await import("drizzle-orm");
const { getDb } = await import("@/lib/db/client");
const { srsCards } = await import("@/lib/db/schema");
const { kg } = await import("@/lib/kg/graph");
const { createQuiz, gradeQuiz } = await import("@/lib/quiz/quiz");

const manifold = {
  name: "Smooth manifold",
  statement: "A smooth manifold is a space that is locally Euclidean with smooth transition maps.",
  kind: "unconditional_truth" as const,
  domain: "differential geometry",
};
const tangent = {
  name: "Tangent vector",
  statement: "A tangent vector at a point is a derivation on the smooth functions defined near that point.",
  kind: "definition" as const,
  domain: "differential geometry",
};
const covector = {
  name: "Covector field",
  statement: "A covector field assigns to each point a covector. This object is also called a 1-form.",
  kind: "definition" as const,
  domain: "differential geometry",
};
const form = {
  name: "Differential form",
  statement: "A differential form is a smooth antisymmetric covariant tensor field.",
  kind: "definition" as const,
  domain: "differential geometry",
};
const derivative = {
  name: "Exterior derivative",
  statement: "The exterior derivative extends the differential of a function to forms of every degree.",
  kind: "derived" as const,
  domain: "differential geometry",
};
const stokes = {
  name: "Stokes theorem",
  statement: "The integral of a form over the boundary of a region equals the integral of its exterior derivative over the region.",
  kind: "derived" as const,
  domain: "differential geometry",
};
const pullback = {
  name: "Pullback of a form",
  statement: "The pullback of a differential form along a smooth map is the form on the domain obtained by precomposing with the derivative.",
  kind: "derived" as const,
  domain: "differential geometry",
};

const concepts = await kg.resolveConcepts([manifold, tangent, covector, form, derivative, stokes]);
const byName = new Map(concepts.map((concept) => [concept.name, concept]));
const manifoldNode = byName.get("Smooth manifold");
const tangentNode = byName.get("Tangent vector");
const covectorNode = byName.get("Covector field");
const formNode = byName.get("Differential form");
const derivativeNode = byName.get("Exterior derivative");
const stokesNode = byName.get("Stokes theorem");
if (!manifoldNode || !tangentNode || !covectorNode || !formNode || !derivativeNode || !stokesNode) {
  throw new Error("expected six concepts");
}

await kg.addDependencies([
  { from: tangentNode.id, to: manifoldNode.id, why: "tangent vectors live on a manifold" },
  { from: covectorNode.id, to: tangentNode.id, why: "a covector eats a tangent vector" },
  { from: formNode.id, to: covectorNode.id, why: "forms are built from covector fields" },
  { from: derivativeNode.id, to: formNode.id, why: "the exterior derivative acts on forms" },
  { from: stokesNode.id, to: derivativeNode.id, why: "Stokes compares a form with its exterior derivative" },
]);

const [oneForm] = await kg.resolveConcepts([
  {
    name: "1-form",
    statement: "A 1-form is a smooth field of covectors on a manifold.",
    kind: "definition",
    domain: "differential geometry",
  },
]);
if (!oneForm) throw new Error("1-form was not resolved");
if (oneForm.id !== covectorNode.id) {
  console.error(
    JSON.stringify({
      error: "canonicalizer missed the synonym",
      oneForm,
      covector: covectorNode,
    }),
  );
  process.exit(1);
}

const options = [
  { label: "a derivation on smooth functions", value: "derivation" },
  { label: "a coordinate chart", value: "chart" },
  { label: "a transition map", value: "transition" },
  { label: "a partition of unity", value: "partition" },
];

await createQuiz(
  "smoke-correct",
  {
    question: "A tangent vector is which object?",
    options,
    multiSelect: false,
    correctAnswer: "derivation",
    explanation: "It is a derivation on the smooth functions near the point.",
    shuffle: false,
    concepts: [tangent],
  },
  null,
);

const gradedCorrect = await gradeQuiz(
  {
    quizId: "smoke-correct",
    selected: ["derivation"],
    dontKnow: false,
    confidence: "sure",
    note: null,
  },
  null,
);

const gradedWrong = await (async () => {
  await createQuiz(
    "smoke-wrong",
    {
      question: "A differential form is which tensor field?",
      options: [
        { label: "a symmetric contravariant field", value: "symmetric" },
        { label: "an antisymmetric covariant field", value: "antisymmetric" },
        { label: "a scalar density", value: "density" },
        { label: "a connection", value: "connection" },
      ],
      multiSelect: false,
      correctAnswer: "antisymmetric",
      explanation: "A differential form is alternating and covariant.",
      shuffle: false,
      concepts: [form],
    },
    null,
  );
  return gradeQuiz(
    {
      quizId: "smoke-wrong",
      selected: ["symmetric"],
      dontKnow: false,
      confidence: "sure",
      note: null,
    },
    null,
  );
})();

const gradedGap = await (async () => {
  await createQuiz(
    "smoke-gap",
    {
      question: "Stokes theorem equates which two integrals?",
      options: [
        { label: "the form over the boundary and the exterior derivative over the region", value: "stokes" },
        { label: "the metric over the region and the curvature over the boundary", value: "metric" },
        { label: "the vector field over the chart and the coordinate basis over the point", value: "chart" },
        { label: "the volume over the manifold and the orientation over the atlas", value: "volume" },
      ],
      multiSelect: false,
      correctAnswer: "stokes",
      explanation: "The boundary integral of the form equals the region integral of its exterior derivative.",
      shuffle: false,
      concepts: [stokes],
    },
    null,
  );
  return gradeQuiz(
    { quizId: "smoke-gap", selected: [], dontKnow: true, confidence: null, note: null },
    null,
  );
})();

const createdPullback = (await kg.resolveConcepts([pullback]))[0];
if (!createdPullback) throw new Error("pullback was not resolved");
for (let index = 0; index < 3; index += 1) {
  const quizId = `smoke-solid-${index}`;
  await createQuiz(
    quizId,
    {
      question: "Pullback sends a form on the codomain where?",
      options: [
        { label: "to a form on the domain", value: "domain" },
        { label: "to a form on the tangent bundle only", value: "bundle" },
        { label: "to a vector field on the codomain", value: "vector" },
        { label: "to a chart on the atlas", value: "chart" },
      ],
      multiSelect: false,
      correctAnswer: "domain",
      explanation: "Pullback precomposes the form with the derivative of the map.",
      shuffle: false,
      concepts: [pullback],
    },
    null,
  );
  await gradeQuiz(
    { quizId, selected: ["domain"], dontKnow: false, confidence: "sure", note: null },
    null,
  );
}

const solid = await kg.conceptDetail(createdPullback.id);
if (!solid || solid.status !== "solid") {
  throw new Error(`pullback status was ${solid?.status ?? "missing"} mastery ${solid?.state.mastery ?? "missing"}`);
}

const overdue = Date.now() - 7 * 24 * 60 * 60 * 1000;
getDb().update(srsCards).set({ due: overdue }).where(eq(srsCards.conceptId, solid.id)).run();

await createQuiz(
  "smoke-ungraded",
  {
    question: "The exterior derivative raises the degree of a form by how much?",
    options: [
      { label: "by one", value: "one" },
      { label: "by two", value: "two" },
      { label: "by zero", value: "zero" },
      { label: "by the dimension", value: "dimension" },
    ],
    multiSelect: false,
    correctAnswer: "one",
    explanation: "d increases form degree by 1.",
    shuffle: false,
    concepts: [derivative],
  },
  null,
);

const report = {
  synonym: { name: oneForm.name, id: oneForm.id, aliases: oneForm.aliases, matchedCovector: true },
  grades: { correct: gradedCorrect, wrong: gradedWrong, dontKnow: gradedGap },
  solid: { id: solid.id, status: solid.status, mastery: solid.state.mastery, due: overdue },
  ungraded: { quizId: "smoke-ungraded", correctValue: "one" },
  fullGraph: await kg.fullGraph(),
  covector: await kg.conceptDetail(covectorNode.id),
  form: await kg.conceptDetail(formNode.id),
  pullback: await kg.conceptDetail(solid.id),
};

console.log(JSON.stringify(report, null, 2));
process.exit(0);
