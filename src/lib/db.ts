// Connection to the PostgreSQL database (Supabase). Server only.
import pg from "pg";

import { numberPlaceholders } from "./sql";

// Counts, sums and ids arrive as text by default; the app expects numbers.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);

export interface RowDataPacket {
  // biome-ignore lint/suspicious/noExplicitAny: column values depend on the query
  [column: string]: any;
}

export interface ResultSetHeader {
  insertId: number;
  affectedRows: number;
}

export interface Queryable {
  /** Resolves to [rows] for reads, and [{ insertId, affectedRows }] for writes. */
  query<T = RowDataPacket[]>(sql: string, params?: unknown[]): Promise<[T, unknown]>;
  execute<T = RowDataPacket[]>(sql: string, params?: unknown[]): Promise<[T, unknown]>;
}

export interface PoolConnection extends Queryable {
  beginTransaction(): Promise<void>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  release(): void;
}

export interface Pool extends Queryable {
  getConnection(): Promise<PoolConnection>;
}

function createPool(): pg.Pool {
  const address = process.env.DATABASE_URL?.trim();
  if (!address) throw new Error("DATABASE_URL is not set. Add your Supabase connection string to .env.local.");

  const url = new URL(address);
  url.searchParams.delete("sslmode");
  const local = ["localhost", "127.0.0.1"].includes(url.hostname);
  const ca = process.env.DATABASE_CA_CERT?.trim();

  const pool = new pg.Pool({
    connectionString: url.toString(),
    // Always encrypted off this machine. Set DATABASE_CA_CERT to also verify the server.
    ssl: local ? false : ca ? { ca } : { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  // A dropped idle connection must not crash the server.
  pool.on("error", (err) => console.error("database connection error:", err.message));
  return pool;
}

const globalForDb = globalThis as unknown as { pgPool?: pg.Pool };

// Created on first use, so building the app does not need a database.
function pool(): pg.Pool {
  globalForDb.pgPool ??= createPool();
  return globalForDb.pgPool;
}

function queryable(target: () => pg.Pool | pg.PoolClient): Queryable {
  async function query<T>(sql: string, params: unknown[] = []): Promise<[T, unknown]> {
    let text = numberPlaceholders(sql);
    // Every table has an id, which callers read back as insertId.
    if (/^\s*insert\s/i.test(text) && !/\breturning\b/i.test(text)) text += " RETURNING id";
    const result = await target().query(text, params);
    const value =
      result.command === "SELECT"
        ? result.rows
        : { insertId: Number(result.rows[0]?.id ?? 0), affectedRows: result.rowCount ?? 0 };
    return [value as T, result.fields];
  }
  return { query, execute: query };
}

export const db: Pool = {
  ...queryable(pool),
  async getConnection() {
    const client = await pool().connect();
    const run = async (statement: string) => {
      await client.query(statement);
    };
    return {
      ...queryable(() => client),
      beginTransaction: () => run("BEGIN"),
      commit: () => run("COMMIT"),
      rollback: () => run("ROLLBACK"),
      release: () => client.release(),
    };
  },
};
