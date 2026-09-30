import fs from "node:fs";
import path from "node:path";
import { Connection, Database, type LbugValue, type QueryResult } from "lbug";
import { env } from "@/lib/env";

const SCHEMA = [
  `CREATE NODE TABLE IF NOT EXISTS Concept(
    id STRING PRIMARY KEY,
    name STRING,
    nameLower STRING,
    statement STRING,
    kind STRING,
    domain STRING,
    aliases STRING[],
    createdAt INT64
  )`,
  `CREATE REL TABLE IF NOT EXISTS DEPENDS_ON(FROM Concept TO Concept, why STRING)`,
  `CREATE NODE TABLE IF NOT EXISTS Misconception(
    id STRING PRIMARY KEY,
    description STRING,
    createdAt INT64
  )`,
  `CREATE REL TABLE IF NOT EXISTS ABOUT(FROM Misconception TO Concept)`,
];

type GraphHandle = {
  conn: Connection;
  ready: Promise<void>;
};

// Next.js re-evaluates this module on dev reload. A second Database on the same file throws.
const globalForGraph = globalThis as typeof globalThis & { __ladybug?: GraphHandle };

function openGraph(): GraphHandle {
  const dir = path.resolve(env.DATA_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const db = new Database(path.join(dir, "graph.lbug"));
  const conn = new Connection(db);
  // cypher() waits on ready, so schema setup cannot go through cypher().
  const ready = (async () => {
    for (const statement of SCHEMA) {
      await conn.query(statement);
    }
  })();
  return { conn, ready };
}

async function connection(): Promise<Connection> {
  globalForGraph.__ladybug ??= openGraph();
  await globalForGraph.__ladybug.ready;
  return globalForGraph.__ladybug.conn;
}

function singleResult(result: QueryResult | QueryResult[]): QueryResult {
  if (Array.isArray(result)) {
    const first = result[0];
    if (!first) throw new Error("Ladybug returned no query result");
    return first;
  }
  return result;
}

export async function cypher<T extends Record<string, LbugValue>>(
  query: string,
  params: Record<string, LbugValue> = {},
): Promise<T[]> {
  const conn = await connection();
  const prepared = await conn.prepare(query);
  if (!prepared.isSuccess()) {
    throw new Error(prepared.getErrorMessage());
  }
  const result = singleResult(await conn.execute(prepared, params));
  const rows = await result.getAll();
  return rows as T[];
}
