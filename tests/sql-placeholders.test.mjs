import assert from "node:assert/strict";
import { test } from "node:test";

import { numberPlaceholders } from "../src/lib/sql.ts";

test("placeholders are numbered, and quoted text is left alone", () => {
  assert.equal(numberPlaceholders("a = ? AND b = ?"), "a = $1 AND b = $2");
  assert.equal(numberPlaceholders("a = 'why?' AND b = ?"), "a = 'why?' AND b = $1");
  assert.equal(numberPlaceholders(`"odd?" = ? AND c = 'it''s ?' AND d = ?`), `"odd?" = $1 AND c = 'it''s ?' AND d = $2`);
});
