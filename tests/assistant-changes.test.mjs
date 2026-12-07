import assert from "node:assert/strict";
import { test } from "node:test";

import { parseChange } from "../src/features/assistant/change-intent.ts";
import { checkChange, checkCreate } from "../src/features/assistant/change-rules.ts";
import { buildExampleGroups } from "../src/features/assistant/examples.ts";
import { CARD_LIFETIME_MS, createPendingStore } from "../src/features/assistant/pending.ts";
import { signProof, verifyProof } from "../src/lib/session-signature.ts";

const tool = {
  id: 2,
  assetCode: "TL-002",
  name: "Digital Multimeter",
  brand: "Fluke",
  notes: "",
  location: "Main Store",
  totalQty: 1,
  availableQty: 1,
  status: "available",
  condition: "good",
  outQty: 0,
};
const out = { ...tool, totalQty: 10, availableQty: 6, status: "partial_out", outQty: 4 };
const update = (field, value) => ({ op: "update", tool: "TL-002", field, value });

test("every change example is understood, and ordinary questions are not changes", () => {
  const examples = buildExampleGroups({}, true).at(-1);
  assert.equal(examples.fillOnly, true);
  for (const question of examples.questions) assert.ok(parseChange(question)?.change, question);
  for (const group of buildExampleGroups()) {
    for (const question of group.questions) assert.equal(parseChange(question), null, question);
  }
});

test("commands", () => {
  assert.deepEqual(parseChange("please mark tl 2 as under maintenance.").change, update("status", "maintenance"));
  assert.deepEqual(parseChange("move TL-002 to Van 2").change, update("location", "Van 2"));
  assert.deepEqual(parseChange("delete TL-002").change, { op: "retire", tool: "TL-002" });
  assert.deepEqual(parseChange("add tool Site Light, qty 2, category Power & Drilling").change, {
    op: "create",
    name: "Site Light",
    quantity: 2,
    category: "Power & Drilling",
    location: "",
  });
});

test("words inside a new value never cause a refusal", () => {
  const allowed = [
    "move TL-002 to Penang Site",
    "set location of TL-002 to Ipoh Site",
    "rename TL-002 to Team Multimeter",
    "set notes of TL-002 to check all cables",
    "set notes of TL-002 to replaced TL-001 part",
  ];
  for (const text of allowed) assert.ok(parseChange(text)?.change, text);
});

test("refused: bulk, several tools, other records, unclear", () => {
  const refused = ["delete all tools", "retire TL-001 and TL-002", "delete user 2", "update password of Haziq to x", "remove"];
  for (const text of refused) assert.ok(parseChange(text)?.refused, text);
});

test("limits on a tool", () => {
  const refused = (change, snapshot) => assert.equal(checkChange(change, snapshot).ok, false);
  refused({ op: "retire", tool: "x" }, out);
  refused(update("status", "on outstation"), tool);
  refused(update("status", "missing"), out);
  refused(update("quantity", "3"), out);
  refused(update("quantity", "0"), tool);
  refused(update("quantity", "2.5"), tool);
  refused(update("condition", "retired"), tool);
  refused(update("location", "Main Store"), tool);
  refused(update("location", "Van"), { ...tool, condition: "retired" });
  refused({ op: "restore", tool: "x" }, tool);
});

test("allowed changes", () => {
  assert.deepEqual(checkChange(update("status", "maintenance"), tool).updates, { status: "maintenance", available_qty: 0 });
  assert.deepEqual(checkChange(update("quantity", "12"), out).updates, {
    total_qty: 12,
    available_qty: 8,
    status: "partial_out",
  });
  assert.deepEqual(checkChange({ op: "retire", tool: "x" }, tool).updates, { condition: "retired", available_qty: 0 });
  const retired = { ...tool, condition: "retired", availableQty: 0 };
  assert.deepEqual(checkChange({ op: "restore", tool: "x" }, retired).updates, {
    condition: "good",
    available_qty: 1,
    status: "available",
  });
  assert.equal(checkCreate({ op: "create", name: "Light", quantity: 1, category: "Power", location: "" }), null);
  assert.ok(checkCreate({ op: "create", name: "Light", quantity: 20000, category: "Power", location: "" }));
});

test("a card needs two confirmations, works once, expires, and belongs to one user", () => {
  let time = 0;
  const store = createPendingStore(() => time);
  const id = store.add("1", "change");
  assert.equal(store.confirm("2", id, 2).step, "gone");
  assert.equal(store.confirm("1", id, 2).step, "again", "a single call can never apply");
  assert.deepEqual(store.confirm("1", id, 2), { step: "apply", data: "change" });
  assert.equal(store.confirm("1", id, 2).step, "gone");

  const cancelled = store.add("1", "change");
  store.cancel("1", cancelled);
  assert.equal(store.confirm("1", cancelled, 1).step, "gone");

  const old = store.add("1", "change");
  time += CARD_LIFETIME_MS + 1;
  assert.equal(store.confirm("1", old, 1).step, "gone");
});

test("rate limit", () => {
  let time = 0;
  const store = createPendingStore(() => time);
  for (let i = 0; i < 10; i++) assert.equal(store.allowChange("1"), true);
  assert.equal(store.allowChange("1"), false);
  assert.equal(store.allowChange("2"), true);
  time += 10 * 60_000;
  assert.equal(store.allowChange("1"), true);
});

test("session proof cannot be forged, altered or reused after expiry", () => {
  const proof = signProof("2", 1000, "secret");
  assert.equal(verifyProof(proof, "secret", 0), "2");
  assert.equal(verifyProof(proof.replace(/^2\./, "1."), "secret", 0), null);
  assert.equal(verifyProof(proof, "other", 0), null);
  assert.equal(verifyProof(proof, "secret", 2000), null);
  assert.equal(verifyProof("1", "secret", 0), null);
  assert.equal(verifyProof(undefined, "secret", 0), null);
});
