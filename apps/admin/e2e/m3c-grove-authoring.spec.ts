import { expect, test } from "@playwright/test";
import { loadUsers, passwordGrant, signIn, waitForClientReady } from "./auth";

/** Seed Farmington nearby / second grove + bridge fragment (see seed.sql). */
const SEED_GROVE = "aaaaaaaa-bbbb-4ccc-8ddd-000000000010";
const SEED_FRAG_BEGINNING = "aaaaaaaa-bbbb-4ccc-8ddd-000000000030";
const SEED_OTHER_GROVE = "aaaaaaaa-bbbb-4ccc-8ddd-0000000000c0";
const SEED_BRIDGE_FRAG = "aaaaaaaa-bbbb-4ccc-8ddd-0000000000c1";
const SEED_REGION = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";

test.describe("M3c grove authoring", () => {
  test("editor builds grove with fragments, OR prereq, physical + print", async ({
    page,
  }) => {
    const auth = loadUsers();
    const editor = auth.users.editor;
    if (!editor) throw new Error("editor missing");

    await signIn(page, editor.email, editor.password);

    await page.getByRole("link", { name: "Groves" }).click();
    await expect(page.getByRole("heading", { name: "Groves" })).toBeVisible();
    await page.getByRole("link", { name: "New grove" }).click();

    const stamp = Date.now();
    const name = `E2E Grove ${stamp}`;
    await page.getByLabel("Grove name").fill(name);
    await page.getByLabel("Premise").fill("E2E premise");
    // Region select already defaults to first (seed region)
    await page.getByLabel("Region").selectOption(SEED_REGION);
    await page.getByRole("button", { name: "Create grove" }).click();
    await page.waitForURL(/\/story\/groves\/[0-9a-f-]{36}/, { timeout: 20_000 });
    await waitForClientReady(page);

    await expect(page.getByRole("heading", { name })).toBeVisible({
      timeout: 20_000,
    });

    // Fragment A (root, no prereq)
    await page.getByRole("link", { name: "New fragment" }).click();
    await page.getByLabel("Fragment title").fill(`Frag A ${stamp}`);
    await page.getByLabel("Teaser", { exact: true }).fill("Teaser A");
    await page.getByLabel("Tier").selectOption("root");
    await page.getByLabel("Latitude").fill("41.1");
    await page.getByLabel("Longitude").fill("-111.9");
    await page.getByRole("button", { name: "Add fragment" }).click();
    await expect(page.getByText(`Frag A ${stamp}`).first()).toBeVisible({
      timeout: 15_000,
    });

    // Fragment B — hard-nav so FragmentForm remounts cleanly
    const grovePath = new URL(page.url()).pathname;
    await page.goto(`${grovePath}?new=1`);
    await expect(page.getByRole("heading", { name: "Add fragment" })).toBeVisible();
    await page.getByLabel("Fragment title").fill(`Frag B ${stamp}`);
    await page.getByLabel("Teaser", { exact: true }).fill("Teaser B");
    await page.getByLabel("Latitude").fill("41.101");
    await page.getByLabel("Longitude").fill("-111.901");
    await page.getByRole("button", { name: "Add fragment" }).click();
    await expect(page.getByText(`Frag B ${stamp}`).first()).toBeVisible({
      timeout: 15_000,
    });

    // Fragment C — physical
    await page.goto(`${grovePath}?new=1`);
    await expect(page.getByRole("heading", { name: "Add fragment" })).toBeVisible();
    await page.getByLabel("Fragment title").fill(`Frag C ${stamp}`);
    await page.getByLabel("Teaser", { exact: true }).fill("Teaser C");
    await page.getByLabel("Visibility").selectOption("physical");
    await page.getByLabel("Latitude").fill("41.102");
    await page.getByLabel("Longitude").fill("-111.902");
    await page.getByRole("button", { name: "Add fragment" }).click();
    await expect(page.getByText(`Frag C ${stamp}`).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("link", { name: "Print marker" })).toBeVisible();
    await waitForClientReady(page);

    // OR prereq on C: A OR bridge from other seed grove
    await page.getByRole("button", { name: "Add OR group" }).click();
    const multi = page.getByLabel("Prerequisite group 1 members");
    await multi.selectOption([
      // pick Frag A by visible option text
    ]);
    // Select by evaluating options that match Frag A and seed bridge
    await multi.evaluate(
      (el, bridgeId) => {
        const select = el as HTMLSelectElement;
        const values: string[] = [];
        for (const opt of Array.from(select.options)) {
          if (opt.textContent?.includes("Frag A") || opt.value === bridgeId) {
            values.push(opt.value);
          }
        }
        for (const opt of Array.from(select.options)) {
          opt.selected = values.includes(opt.value);
        }
        select.dispatchEvent(new Event("change", { bubbles: true }));
      },
      SEED_BRIDGE_FRAG,
    );
    await page.getByRole("button", { name: "Save prerequisites" }).click();
    // ServerActionForm hard-navs with saveHref cache-bust (same as Save fragment).
    await page.waitForURL(/[?&]_=\d+/, { timeout: 20_000 });
    await waitForClientReady(page);
    await expect(page.getByText(`Frag C ${stamp}`).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("link", { name: "Print marker" })).toBeVisible({
      timeout: 15_000,
    });

    // Save already landed on ?fragment=…; go straight to print. Retry if a
    // stray ServerActionForm assign aborts the first navigation (ERR_ABORTED).
    const fragmentId = new URL(page.url()).searchParams.get("fragment");
    expect(fragmentId).toBeTruthy();
    const printPath = `/print/marker/${fragmentId}`;
    let printed = false;
    for (let attempt = 0; attempt < 3 && !printed; attempt++) {
      try {
        await page.goto(printPath, { waitUntil: "domcontentloaded" });
        printed = true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (!msg.includes("ERR_ABORTED") || attempt === 2) throw err;
        await page.waitForLoadState("domcontentloaded");
      }
    }
    await expect(page.getByLabel("Marker code")).toBeVisible({
      timeout: 15_000,
    });
    const url = page.url();
    expect(url).toMatch(/\/print\/marker\//);
    expect(url).not.toMatch(/[?&]code=/i);
    expect(new URL(url).search).toBe("");
    // Ensure seed other grove id is documented in suite
    expect(SEED_OTHER_GROVE).toBeTruthy();
  });

  test("C1: teaser-only / name-only saves leave geometry unchanged", async ({
    page,
    request,
  }) => {
    const auth = loadUsers();
    const editor = auth.users.editor;
    if (!editor) throw new Error("editor missing");

    await signIn(page, editor.email, editor.password);

    await page.goto(
      `/story/groves/${SEED_GROVE}?fragment=${SEED_FRAG_BEGINNING}`,
    );
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({
      timeout: 20_000,
    });

    const latInput = page.getByLabel("Latitude");
    const lngInput = page.getByLabel("Longitude");
    await expect(latInput).not.toHaveValue("");
    await expect(lngInput).not.toHaveValue("");
    // Must not be the old hard-coded fallback
    await expect(latInput).not.toHaveValue("41.1");
    const latBefore = await latInput.inputValue();
    const lngBefore = await lngInput.inputValue();

    // Role+name avoids checklist chips whose aria-labels also contain "teaser".
    const teaser = page.getByRole("textbox", { name: "Teaser", exact: true });
    const stamp = `C1-teaser-${Date.now()}`;
    await teaser.click({ clickCount: 3 });
    await teaser.press("Backspace");
    await teaser.fill(stamp);
    await expect(teaser).toHaveValue(stamp);
    await page.getByRole("button", { name: "Save fragment" }).click();
    await page.waitForURL(/[?&]_=\d+/, { timeout: 20_000 });
    await waitForClientReady(page);
    await expect(page.getByLabel("Teaser", { exact: true })).toHaveValue(stamp, {
      timeout: 15_000,
    });
    await expect(page.getByLabel("Latitude")).toHaveValue(latBefore);
    await expect(page.getByLabel("Longitude")).toHaveValue(lngBefore);

    const token = await passwordGrant(auth, "editor");
    const locCheck = await request.get(
      `${auth.supabaseUrl}/rest/v1/fragments?id=eq.${SEED_FRAG_BEGINNING}&select=location_geojson`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: auth.anonKey,
        },
      },
    );
    expect(locCheck.ok()).toBeTruthy();
    const locRows = (await locCheck.json()) as {
      location_geojson: { coordinates: number[] };
    }[];
    expect(locRows[0]?.location_geojson?.coordinates?.[1]).toBeCloseTo(
      Number(latBefore),
      5,
    );
    expect(locRows[0]?.location_geojson?.coordinates?.[0]).toBeCloseTo(
      Number(lngBefore),
      5,
    );

    // Grove name-only save (outline is derived; no drawn polygon)
    await expect(
      page.getByText(/Derived outline|Place a fragment to see the derived/i),
    ).toBeVisible();
    const groveName = page.getByLabel("Grove name");
    const nameStamp = `Farmington C1 ${Date.now()}`;
    await groveName.fill(nameStamp);
    await page.getByRole("button", { name: "Save grove" }).click();
    await page.waitForURL(/[?&]_=\d+/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: nameStamp })).toBeVisible({
      timeout: 15_000,
    });
    await waitForClientReady(page);

    const groveCheck = await request.get(
      `${auth.supabaseUrl}/rest/v1/groves?id=eq.${SEED_GROVE}&select=id,slug`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: auth.anonKey,
        },
      },
    );
    expect(groveCheck.ok()).toBeTruthy();
    const groveRows = (await groveCheck.json()) as { id: string }[];
    expect(groveRows[0]?.id).toBe(SEED_GROVE);
  });
});
