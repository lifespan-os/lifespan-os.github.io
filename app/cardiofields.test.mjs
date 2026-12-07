import { test } from "node:test";
import assert from "node:assert/strict";
import * as D from "./pcdomain.js";
import { cardioExtraFields } from "./cardiofields.js";

test("Cardio-Block am Handy mit den Feldern des PCs (1.253.0)", () => {
  const bike = cardioExtraFields(D.cardio, "cycle");
  const pc = D.cardio.cardioFields("cycle").filter((f) => f !== "distance");
  assert.deepEqual(bike.slice(0, pc.length).map((f) => f.key), pc);
  assert.deepEqual(bike.slice(pc.length).map((f) => f.label), ["Ø Puls", "Max. Puls", "kcal brutto", "kcal netto"]);
  assert.ok(bike.find((f) => f.key === "powerW")?.col === "power_w");
  assert.ok(bike.every((f) => f.label && f.col));
  // jede Cardio-Art hat mindestens Puls und kcal
  assert.equal(cardioExtraFields(D.cardio, "other").length >= 4, true);
  assert.equal(cardioExtraFields(null, "run").length, 4);
});
