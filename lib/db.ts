import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "./schema";

const connectionString =
  process.env.DATABASE_URL ??
  "postgres://postgres:postgres@127.0.0.1:5432/radbata";

const globalForDb = globalThis as unknown as {
  __radbataSql?: ReturnType<typeof postgres>;
};

// One pool per process. max: 5 keeps the SSE poller and order transactions
// from starving each other without exhausting a serverless connection limit.
const client =
  globalForDb.__radbataSql ??
  postgres(connectionString, { max: 5, prepare: false });

if (process.env.NODE_ENV !== "production") {
  globalForDb.__radbataSql = client;
}

export const db = drizzle(client, { schema });
export const sqlClient = client;
