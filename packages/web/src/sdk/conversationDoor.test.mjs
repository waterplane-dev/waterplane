// Which way leads back to a conversation: the session that holds it, the archive of its checkout, or none.
import test from "node:test";
import assert from "node:assert/strict";
import { doorTo } from "./conversationDoor.ts";

const sessions = [{ id: "s1", claudeSessionId: "c1" }, { id: "s2", backendSessionId: "p1" }], repos = [{ id: "r", worktreePath: "/x/shop" }];
const to = (id, dir) => doorTo({ id, dir, title: "", at: 0 }, { sessions, repos });

test("a live session comes first, by either id and wherever it ran; else the archive of a checkout this phone lists; else none", () => {
  assert.deepEqual(to("c1", "/x/shop"), { session: sessions[0] });
  assert.deepEqual(to("p1", null), { session: sessions[1] });
  assert.deepEqual(to("gone", "/x/shop"), { repoId: "r", dir: "/x/shop" });
  assert.equal(to("gone", "/x/hidden"), null);
  assert.equal(to("gone", null), null);
});
