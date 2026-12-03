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

import { createRevision, updateTellingTitle } from "./actions";

function fd(entries: Record<string, string>): FormData {
  const form = new FormData();
  for (const [k, v] of Object.entries(entries)) form.set(k, v);
  return form;
}

function writerStaff() {
  return {
    user_id: "user-1",
    display_name: "W",
    role: "writer" as const,
    active: true,
  };
}

type FromHandler = (table: string) => unknown;

function clientWith(fromImpl: FromHandler) {
  return {
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }),
    },
    from: (table: string) => fromImpl(table),
  };
}

describe("createRevision telling titles", () => {
  beforeEach(() => {
    redirect.mockClear();
    revalidatePath.mockClear();
    createClient.mockReset();
    loadStaff.mockReset();
    loadStaff.mockResolvedValue(writerStaff());
  });

  it("rejects Contingency without telling title", async () => {
    createClient.mockResolvedValue(
      clientWith(() => {
        throw new Error("should not write");
      }),
    );
    const result = await createRevision(
      fd({
        grove_id: "g1",
        fragment_id: "f1",
        is_first: "0",
        change_kind: "contingency",
        telling_title: "",
        include_day: "on",
        day_narration_asset_id: "a1",
        day_transcript: "hi",
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/Telling title/i);
  });

  it("Correction does not require telling title and stores null", async () => {
    const inserts: Record<string, unknown>[] = [];
    createClient.mockResolvedValue(
      clientWith((table) => {
        if (table === "fragment_revisions") {
          return {
            insert: (row: Record<string, unknown>) => {
              inserts.push(row);
              return {
                select: () => ({
                  single: async () => ({
                    data: { id: "rev-new" },
                    error: null,
                  }),
                }),
              };
            },
          };
        }
        if (table === "audio_assets") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { duration_ms: 1000, kind: "narration" },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "revision_versions") {
          return {
            insert: async () => ({ error: null }),
            delete: () => ({ eq: async () => ({ error: null }) }),
            update: () => ({ eq: async () => ({ error: null }) }),
          };
        }
        throw new Error(`unexpected table ${table}`);
      }),
    );

    const result = await createRevision(
      fd({
        grove_id: "g1",
        fragment_id: "f1",
        is_first: "0",
        change_kind: "correction",
        telling_title: "Ignored",
        include_day: "on",
        day_narration_asset_id: "a1",
        day_transcript: "hi",
      }),
    );
    expect(result.ok).toBe(true);
    expect(inserts[0]?.telling_title).toBeNull();
  });
});

describe("updateTellingTitle", () => {
  beforeEach(() => {
    revalidatePath.mockClear();
    createClient.mockReset();
    loadStaff.mockReset();
    loadStaff.mockResolvedValue(writerStaff());
  });

  it("updates only telling_title on Contingency; does not insert a revision", async () => {
    const updates: Record<string, unknown>[] = [];
    let insertCalled = false;
    createClient.mockResolvedValue(
      clientWith((table) => {
        if (table === "fragment_revisions") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: "rev-1",
                      status: "published",
                      change_kind: "contingency",
                      revision_no: 1,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
            update: (row: Record<string, unknown>) => {
              updates.push(row);
              return {
                eq: async () => ({ error: null }),
              };
            },
            insert: () => {
              insertCalled = true;
              return { select: () => ({ single: async () => ({ data: null, error: null }) }) };
            },
          };
        }
        throw new Error(`unexpected table ${table}`);
      }),
    );

    const result = await updateTellingTitle(
      fd({
        grove_id: "g1",
        fragment_id: "f1",
        revision_id: "rev-1",
        telling_title: "Renamed after Correction",
      }),
    );
    expect(result.ok).toBe(true);
    expect(insertCalled).toBe(false);
    expect(updates).toHaveLength(1);
    expect(updates[0]?.telling_title).toBe("Renamed after Correction");
    expect(Object.keys(updates[0] ?? {}).sort()).toEqual([
      "telling_title",
      "updated_at",
    ]);
  });

  it("refuses title edit on a Correction row", async () => {
    createClient.mockResolvedValue(
      clientWith((table) => {
        if (table === "fragment_revisions") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: "rev-2",
                      status: "published",
                      change_kind: "correction",
                      revision_no: 2,
                    },
                    error: null,
                  }),
                }),
              }),
            }),
          };
        }
        throw new Error(`unexpected ${table}`);
      }),
    );
    const result = await updateTellingTitle(
      fd({
        grove_id: "g1",
        fragment_id: "f1",
        revision_id: "rev-2",
        telling_title: "Nope",
      }),
    );
    expect(result.ok).toBe(false);
  });
});
