import { migrate } from "../db/migrate";
import { openNodeSqlite } from "../db/nodeSqlite";
import { getKv, setKv } from "../db/repos";
import {
  WELCOME_DONE_KEY,
  brandIntroDurationMs,
  isWelcomeDone,
  setWelcomeDone,
  shouldShowWelcome,
} from "./firstRun";

test("welcome incomplete → shown; after complete → not shown again", async () => {
  const db = openNodeSqlite();
  await migrate(db);
  expect(await isWelcomeDone(db)).toBe(false);
  expect(shouldShowWelcome(await getKv(db, WELCOME_DONE_KEY))).toBe(true);

  await setWelcomeDone(db);
  expect(await isWelcomeDone(db)).toBe(true);
  expect(shouldShowWelcome(await getKv(db, WELCOME_DONE_KEY))).toBe(false);

  // Idempotent — later launches stay done.
  await setWelcomeDone(db);
  expect(await getKv(db, WELCOME_DONE_KEY)).toBe("1");
  await db.close();
});

test("shouldShowWelcome treats only exact flag as done", async () => {
  expect(shouldShowWelcome(null)).toBe(true);
  expect(shouldShowWelcome("0")).toBe(true);
  expect(shouldShowWelcome("true")).toBe(true);
  expect(shouldShowWelcome("1")).toBe(false);
  const db = openNodeSqlite();
  await migrate(db);
  await setKv(db, WELCOME_DONE_KEY, "yes");
  expect(await isWelcomeDone(db)).toBe(false);
  await db.close();
});

test("brand intro respects reduced motion", () => {
  expect(brandIntroDurationMs(false)).toBe(4500);
  expect(brandIntroDurationMs(true)).toBe(2600);
});
