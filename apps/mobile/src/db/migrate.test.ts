import { DEVICE_TABLES } from "./migrations";
import { migrate } from "./migrate";
import { openNodeSqlite } from "./nodeSqlite";
import {
  getCompletion,
  insertCompletionIgnore,
  listMetCharacters,
  markCharacterSeen,
  upsertMetCharacter,
} from "./repos";

test("migration 1 creates every device table", async () => {
  const db = openNodeSqlite();
  const version = await migrate(db);
  expect(version).toBe(2);
  const rows = await db.getAll<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
  );
  const names = rows.map((row) => row.name).sort();
  expect(names).toEqual([...DEVICE_TABLES].sort());
  const again = await migrate(db);
  expect(again).toBe(2);
  await db.close();
});

test("migration 2 adds seen_at on met_characters", async () => {
  const db = openNodeSqlite();
  await migrate(db);
  const cols = await db.getAll<{ name: string }>("PRAGMA table_info(met_characters)");
  expect(cols.map((c) => c.name)).toContain("seen_at");
  await db.close();
});

test("listMetCharacters and markCharacterSeen", async () => {
  const db = openNodeSqlite();
  await migrate(db);
  await upsertMetCharacter(db, {
    character_id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
    met_at: "2026-01-01T00:00:00Z",
    fragment_id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000002",
  });
  const before = await listMetCharacters(db);
  expect(before).toHaveLength(1);
  expect(before[0]?.seen_at).toBeNull();
  await markCharacterSeen(
    db,
    "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
    "2026-01-02T00:00:00Z",
  );
  const after = await listMetCharacters(db);
  expect(after[0]?.seen_at).toBe("2026-01-02T00:00:00Z");
  await db.close();
});

test("a second completion for the same version keeps the first row", async () => {
  const db = openNodeSqlite();
  await migrate(db);
  const key = {
    fragment_id: "33333333-3333-4333-8333-333333333333",
    revision_no: 1,
    time_window: "day",
    on_site: 1,
    trigger: "proximity",
    session_id: "session-1",
  };
  await insertCompletionIgnore(db, { ...key, completed_at: "2026-01-01T00:00:00Z" });
  await insertCompletionIgnore(db, { ...key, completed_at: "2026-06-01T00:00:00Z" });
  const row = await getCompletion(db, key.fragment_id, key.revision_no, key.time_window);
  expect(row?.completed_at).toBe("2026-01-01T00:00:00Z");
  await db.close();
});
