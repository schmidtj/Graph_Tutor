import type { UIMessage } from "ai";
import { integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type {
  Confidence,
  LessonPlan,
  Phase,
  QuizInput,
  QuizOutcome,
  SessionRole,
} from "@/lib/domain";

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  goal: text("goal").notNull(),
  phase: text("phase").$type<Phase>().notNull(),
  plan: text("plan", { mode: "json" }).$type<LessonPlan>(),
  createdAt: integer("createdAt").notNull(),
  updatedAt: integer("updatedAt").notNull(),
});

export const messages = sqliteTable("messages", {
  id: text("id").primaryKey(),
  sessionId: text("sessionId").notNull(),
  position: integer("position").notNull(),
  message: text("message", { mode: "json" }).$type<UIMessage>().notNull(),
});

export const quizzes = sqliteTable("quizzes", {
  id: text("id").primaryKey(),
  sessionId: text("sessionId"),
  input: text("input", { mode: "json" }).$type<QuizInput>().notNull(),
  displayOptions: text("displayOptions", { mode: "json" })
    .$type<{ label: string; value: string }[]>()
    .notNull(),
  conceptIds: text("conceptIds", { mode: "json" }).$type<string[]>().notNull(),
  createdAt: integer("createdAt").notNull(),
});

export const quizAttempts = sqliteTable("quiz_attempts", {
  id: text("id").primaryKey(),
  quizId: text("quizId").notNull(),
  sessionId: text("sessionId"),
  conceptIds: text("conceptIds", { mode: "json" }).$type<string[]>().notNull(),
  outcome: text("outcome", { mode: "json" }).$type<QuizOutcome>().notNull(),
  optionCount: integer("optionCount").notNull(),
  confidence: text("confidence").$type<Confidence>(),
  note: text("note"),
  createdAt: integer("createdAt").notNull(),
});

export const conceptState = sqliteTable("concept_state", {
  conceptId: text("conceptId").primaryKey(),
  mastery: real("mastery").notNull(),
  evidenceCount: integer("evidenceCount").notNull(),
  lastEvidenceAt: integer("lastEvidenceAt"),
});

export const srsCards = sqliteTable("srs_cards", {
  conceptId: text("conceptId").primaryKey(),
  card: text("card", { mode: "json" }).$type<Record<string, unknown>>().notNull(),
  due: integer("due").notNull(),
});

export const sessionConcepts = sqliteTable(
  "session_concepts",
  {
    sessionId: text("sessionId").notNull(),
    conceptId: text("conceptId").notNull(),
    role: text("role").$type<SessionRole>().notNull(),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.conceptId, table.role] })],
);

export const INIT_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  goal TEXT NOT NULL,
  phase TEXT NOT NULL,
  plan TEXT,
  createdAt INTEGER NOT NULL,
  updatedAt INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  sessionId TEXT NOT NULL,
  position INTEGER NOT NULL,
  message TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS quizzes (
  id TEXT PRIMARY KEY,
  sessionId TEXT,
  input TEXT NOT NULL,
  displayOptions TEXT NOT NULL,
  conceptIds TEXT NOT NULL,
  createdAt INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  quizId TEXT NOT NULL,
  sessionId TEXT,
  conceptIds TEXT NOT NULL,
  outcome TEXT NOT NULL,
  optionCount INTEGER NOT NULL,
  confidence TEXT,
  note TEXT,
  createdAt INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS concept_state (
  conceptId TEXT PRIMARY KEY,
  mastery REAL NOT NULL,
  evidenceCount INTEGER NOT NULL,
  lastEvidenceAt INTEGER
);
CREATE TABLE IF NOT EXISTS srs_cards (
  conceptId TEXT PRIMARY KEY,
  card TEXT NOT NULL,
  due INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS session_concepts (
  sessionId TEXT NOT NULL,
  conceptId TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (sessionId, conceptId, role)
);
`;
