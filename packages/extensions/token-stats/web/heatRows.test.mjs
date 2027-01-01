import { test } from "node:test";
import assert from "node:assert/strict";
import { boxesPerRow, HEAT_DATE_PX, heatRows } from "./heatRows.ts";

test("R-usage-025: every row of boxes says the days its first and last box began, and no box is lost", () => {
  const cells = Array.from({ length: 17 }, (_, i) => ({ openedAt: new Date(2026, 8, 3 + i * 7, 19).getTime(), back: 16 - i }));
  const rows = heatRows(cells, 12, new Date(2026, 11, 31).getTime());
  assert.deepEqual(rows.map((r) => [r.from, r.to, r.cells.length]), [["Sep 3", "Nov 19", 12], ["Nov 26", "Dec 24", 5]]);
  assert.deepEqual(rows.flatMap((r) => r.cells), cells);
  const n = boxesPerRow(362, 20, 4);
  assert.ok(n * 20 + (n - 1) * 4 + 2 * HEAT_DATE_PX <= 362);
  assert.equal(boxesPerRow(40, 20, 4), 1);
});
