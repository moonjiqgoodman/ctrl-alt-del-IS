// Runs SQL files against DATABASE_URL (from .env.local unless already set).
// Usage: node scripts/setup-database.mjs supabase/schema.sql [data.sql ...]
// Optional: ADMIN_EMAIL and ADMIN_PASSWORD set that user's sign-in password.
import { randomBytes, scryptSync } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

import pg from "pg";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const address = process.env.DATABASE_URL?.trim();
if (!address) {
  console.error("DATABASE_URL is not set. Add your Supabase connection string to .env.local.");
  process.exit(1);
}

const url = new URL(address);
url.searchParams.delete("sslmode");
const local = ["localhost", "127.0.0.1"].includes(url.hostname);
const client = new pg.Client({ connectionString: url.toString(), ssl: local ? false : { rejectUnauthorized: false } });

try {
  await client.connect();
  console.log(`Connected to ${local ? "a local database" : "the hosted database"}.`);
  for (const file of process.argv.slice(2)) {
    await client.query(readFileSync(file, "utf8"));
    console.log(`Applied ${file}`);
  }

  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  if (email && password) {
    if (password.length < 10) throw new Error("ADMIN_PASSWORD must be at least 10 characters.");
    const salt = randomBytes(16).toString("hex");
    const hash = `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
    const result = await client.query("update users set password_hash = $1 where email = $2", [hash, email]);
    console.log(result.rowCount ? `Password set for ${email}` : `No user with email ${email}`);
  }

  const tables = await client.query("select tablename from pg_tables where schemaname = 'public' order by 1");
  for (const { tablename } of tables.rows) {
    const count = await client.query(`select count(*) from "${tablename}"`);
    console.log(`  ${tablename}: ${count.rows[0].count}`);
  }
} catch (err) {
  // Only the message: the error object can carry the connection details.
  console.error("Setup failed:", err.message);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
