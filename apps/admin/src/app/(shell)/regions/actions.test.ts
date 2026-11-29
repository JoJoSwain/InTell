import { beforeEach, describe, expect, it, vi } from "vitest";

const redirect = vi.fn((url: string) => {
  throw new Error(`REDIRECT:${url}`);
});
const revalidatePath = vi.fn();
const createClient = vi.fn();
const loadStaff = vi.fn();

vi.mock("next/navigation", () => ({
  redirect: (...args: unknown[]) => redirect(...(args as [string])),
}));
vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => createClient(),
}));
vi.mock("@/lib/staff", async () => {
  const actual = await vi.importActual<typeof import("@/lib/staff")>(
    "@/lib/staff",
  );
  return {
    ...actual,
    loadStaff: (...args: unknown[]) => loadStaff(...args),
  };
});

import { saveRegion } from "./actions";

function fd(entries: Record<string, string>): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(entries)) form.set(k, v);
  return form;
}

const polygon = JSON.stringify({
  type: "Polygon",
  coordinates: [
    [
      [-111.93, 40.96],
      [-111.91, 40.96],
      [-111.91, 40.97],
      [-111.93, 40.97],
      [-111.93, 40.96],
    ],
  ],
});

describe("saveRegion (PX bounds required)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadStaff.mockResolvedValue({
      user_id: "user-1",
      display_name: "E",
      role: "editor",
      active: true,
    });
  });

  it("rejects missing bounds", async () => {
    createClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
      rpc: vi.fn(),
    });
    const result = await saveRegion(
      fd({
        id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
        name: "Farmington",
        slug: "farmington",
        timezone: "America/Denver",
        lat: "40.96",
        lng: "-111.92",
        bounds: "",
      }),
    );
    expect(result).toEqual({ ok: false, error: "bounds are required" });
  });

  it("passes bounds GeoJSON through to fn_admin_upsert_region", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
      error: null,
    });
    createClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: { id: "user-1" } } }) },
      rpc,
    });
    const result = await saveRegion(
      fd({
        id: "aaaaaaaa-bbbb-4ccc-8ddd-000000000001",
        name: "Farmington",
        slug: "farmington",
        timezone: "America/Denver",
        lat: "40.96",
        lng: "-111.92",
        bounds: polygon,
      }),
    );
    expect(result.ok).toBe(true);
    expect(rpc).toHaveBeenCalledWith(
      "fn_admin_upsert_region",
      expect.objectContaining({
        p_bounds_geojson: polygon,
      }),
    );
  });
});
