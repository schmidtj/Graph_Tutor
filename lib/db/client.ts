import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { env } from "@/lib/env";
import * as schema from "@/lib/db/schema";

export type AppDatabase = BetterSQLite3Database<typeof schema>;

type SqliteHandle = { db: AppDatabase };

const globalForDb = globalThis as typeof globalThis & { __appDb?: SqliteHandle };

function openDatabase(): SqliteHandle {
  const dir = path.resolve(env.DATA_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const sqlite = new Database(path.join(dir, "app.db"));
  sqlite.exec(schema.INIT_SQL);
  return { db: drizzle(sqlite, { schema }) };
}

export function getDb(): AppDatabase {
  globalForDb.__appDb ??= openDatabase();
  return globalForDb.__appDb.db;
}
