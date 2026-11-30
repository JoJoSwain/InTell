import { expect, test } from "@playwright/test";
import { loadUsers, signIn, waitForClientReady } from "./auth";

const REGION = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
const MARSH = "aaaaaaaa-bbbb-4ccc-8ddd-000000000080";
const MUSIC_ZONE = "aaaaaaaa-bbbb-4ccc-8ddd-000000000090";

test.describe("M7-A2 sound authoring creates", () => {
  test("editor creates profile, layer, zone, and cue", async ({ page }) => {
    test.setTimeout(180_000);
    const auth = loadUsers();
    // editor has canEditSound; e2e:prepare does not mint a dedicated sound user
    const editor = auth.users.editor;
    if (!editor) throw new Error("editor user missing");

    const stamp = Date.now();
    await signIn(page, editor.email, editor.password);

    // Profile
    await page.goto("/sound/profiles");
    await expect(
      page.getByRole("heading", { name: "Ambience profiles" }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("Profile slug").fill(`e2e-prof-${stamp}`);
    await page.getByLabel("Profile name").fill(`E2E Profile ${stamp}`);
    await page.getByLabel("Profile region").selectOption(REGION);
    await page.getByRole("button", { name: "Create ambience profile" }).click();
    await expect(page).toHaveURL(/\/sound\/profiles\/[0-9a-f-]+/, {
      timeout: 30_000,
    });
    await waitForClientReady(page);
    await expect(
      page.getByRole("heading", { name: `e2e-prof-${stamp}` }),
    ).toBeVisible({ timeout: 15_000 });

    // Layer on the new profile (stays on profile; link proves create)
    await page.getByLabel("New layer name").fill(`E2E layer ${stamp}`);
    await page.getByLabel("New layer kind").selectOption("oneshot");
    await page.getByLabel("New layer time window").selectOption("day");
    await page.getByRole("button", { name: "Create ambience layer" }).click();
    await expect(page).toHaveURL(/\/sound\/profiles\/[0-9a-f-]+/, {
      timeout: 30_000,
    });
    await waitForClientReady(page);
    await expect(
      page.getByRole("link", { name: `Edit layer E2E layer ${stamp}` }),
    ).toBeVisible({ timeout: 15_000 });

    // Ambience zone
    await page.goto("/sound/zones");
    await expect(
      page.getByRole("heading", { name: "Sound zones" }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("New ambience zone name").fill(`E2E amb zone ${stamp}`);
    await page.getByLabel("New ambience zone region").selectOption(REGION);
    await page.getByLabel("New ambience zone profile").selectOption(MARSH);
    await page.getByRole("button", { name: "Create ambience zone" }).click();
    await expect(page).toHaveURL(/\/sound\/zones/, { timeout: 30_000 });
    await waitForClientReady(page);
    await expect(
      page.locator(`input[name="name"][value="E2E amb zone ${stamp}"]`).first(),
    ).toBeVisible({ timeout: 15_000 });

    // Music cue
    await page.goto("/sound/music");
    await expect(
      page.getByRole("heading", { name: "Music", exact: true }),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByLabel("New cue name").fill(`E2E cue ${stamp}`);
    await page.getByLabel("New cue music zone").selectOption(MUSIC_ZONE);
    await page.getByLabel("New cue grove").selectOption("");
    await page.getByLabel("New cue time window").selectOption("day");
    await page.getByRole("button", { name: "Create music cue" }).click();
    await expect(page).toHaveURL(/\/sound\/music\/cues\/[0-9a-f-]+/, {
      timeout: 30_000,
    });
    await waitForClientReady(page);
    await expect(page.getByLabel("Cue name")).toHaveValue(`E2E cue ${stamp}`, {
      timeout: 15_000,
    });
  });
});
