// Pure and import-free, so it can be unit tested.

/** Turns `?` placeholders into PostgreSQL's $1, $2 and so on, leaving quoted text alone. */
export function numberPlaceholders(sql: string): string {
  let count = 0;
  return sql.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"|\?/g, (match) => (match === "?" ? `$${++count}` : match));
}
