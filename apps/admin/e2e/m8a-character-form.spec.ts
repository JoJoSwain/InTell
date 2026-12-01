import { expect, test, type Page } from "@playwright/test";
import { loadUsers, signIn, waitForClientReady } from "./auth";

const CHAR_RIVER = "aaaaaaaa-bbbb-4ccc-8ddd-000000000020";
const FRAG1 = "aaaaaaaa-bbbb-4ccc-8ddd-000000000030";
const FRAG3 = "aaaaaaaa-bbbb-4ccc-8ddd-000000000032";

function stamp(label: string): string {
  return `M8a ${label} ${Date.now()}`;
}

async function waitForHydratedForm(page: Page) {
  await page.waitForLoadState("domcontentloaded");
  await waitForClientReady(page);
  await page.waitForFunction(() => {
    const btn = document.querySelector(
      'button[aria-label="Save character"]',
    ) as HTMLButtonElement | null;
    return !!btn && !btn.disabled;
  });
}

async function saveOnce(page: Page) {
  const before = page.url();
  await page.getByRole("button", { name: "Save character" }).click();
  await page.waitForURL((url) => url.toString() !== before, { timeout: 30_000 });
  await waitForHydratedForm(page);
}

test.describe("M8-A character form", () => {
  test("saves card fields and highlights once", async ({ page }) => {
    const auth = loadUsers();
    const writer = auth.users.writer;
    if (!writer) throw new Error("writer missing");

    await signIn(page, writer.email, writer.password);
    await page.goto(`/story/characters/${CHAR_RIVER}`);
    await expect(page.getByLabel("Card description")).toBeVisible({
      timeout: 15_000,
    });
    await waitForHydratedForm(page);

    await page.getByLabel("Has a Chronicles card").check();
    const intro = stamp("card");
    await page.getByLabel("Card description").fill(intro);
    await page.getByLabel("Leitmotif description").fill("a warm horn call");

    await page.getByLabel("Highlight 1 fragment").selectOption(FRAG1);
    await page.getByLabel("Highlight 1 title").fill("Gate");
    await page.getByLabel("Highlight 2 fragment").selectOption(FRAG3);
    await page.getByLabel("Highlight 2 title").fill("Path");

    await expect(
      page.getByText("Highlights update when this character is included in a release."),
    ).toBeVisible();

    await saveOnce(page);

    await expect(page.getByLabel("Has a Chronicles card")).toBeChecked();
    await expect(page.getByLabel("Card description")).toHaveValue(intro);
    await expect(page.getByLabel("Highlight 1 title")).toHaveValue("Gate");
    await expect(page.getByLabel("Highlight 2 title")).toHaveValue("Path");
  });
});
