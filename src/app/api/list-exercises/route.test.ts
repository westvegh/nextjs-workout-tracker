import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiExercise } from "@/lib/exercise-api/types";
import { DEMO_SAMPLE_VIDEO_IDS } from "@/lib/demo-gate";
import {
  CDN_VIDEO_HOST,
  SECRET,
  allStrings,
  installFakeUpstream,
  sampleRows,
} from "@/test-utils/fake-upstream";

// unstable_cache needs a Next.js request context; the cached loader is
// covered separately in demo-samples.test.ts.
vi.mock("@/lib/demo-samples", async () => {
  const fixtures = await import("@/test-utils/fake-upstream");
  return {
    fetchDemoSampleExercises: vi.fn(async () => fixtures.sampleRows()),
  };
});

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;
const SAMPLE_SET = new Set<string>(DEMO_SAMPLE_VIDEO_IDS);

type ListBody = {
  data: ApiExercise[];
  total: number | null;
  demoLimited?: boolean;
  error?: string;
};

async function get(query: string) {
  const { GET } = await import("./route");
  const res = await GET(new Request(`http://localhost/api/list-exercises${query}`));
  return { res, body: (await res.json()) as ListBody };
}

/** Fails if any long-form text or non-sample video URL is in the body. */
function expectNoLeaks(body: ListBody) {
  const strings = allStrings(body);
  expect(strings.filter((s) => s.includes(SECRET))).toEqual([]);
  for (const ex of body.data) {
    expect(ex.instructions).toEqual([]);
    expect(ex.overview).toBe("");
    expect(ex.exerciseTips).toEqual([]);
    expect(ex.commonMistakes).toEqual([]);
    expect(ex.safetyInfo).toBe("");
    expect(ex.variations).toEqual([]);
    expect(ex.keywords).toEqual([]);
    expect(ex.images).toEqual([]);
    expect(ex.secondaryMuscles).toEqual([]);
    if (!SAMPLE_SET.has(ex.id)) expect(ex.videos).toEqual([]);
  }
  const videoUrls = strings.filter((s) => s.includes(CDN_VIDEO_HOST));
  for (const url of videoUrls) {
    const id = url.split("/").pop()!.replace(/\.mp4$/, "");
    expect(SAMPLE_SET.has(id)).toBe(true);
  }
}

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, EXERCISEAPI_KEY: "test-key" };
  delete process.env.HOSTED_DEMO_MODE;
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  process.env = { ...ORIGINAL_ENV };
});

describe("GET /api/list-exercises — hosted demo mode ON", () => {
  beforeEach(() => {
    process.env.HOSTED_DEMO_MODE = "1";
  });

  it("videos=1 returns only the 15 sample IDs, sanitized, with no upstream list call", async () => {
    const { calls } = installFakeUpstream();
    const { res, body } = await get("?videos=1&limit=100&offset=0");
    expect(res.status).toBe(200);
    expect(body.data.length).toBeLessThanOrEqual(15);
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data.every((ex) => SAMPLE_SET.has(ex.id))).toBe(true);
    expect(body.data.every((ex) => ex.videos.length === 1)).toBe(true);
    expect(body.total).toBe(15);
    expect(body.demoLimited).toBe(false);
    expectNoLeaks(body);
    expect(calls.some((c) => c.url.pathname.endsWith("/exercises"))).toBe(false);
    expect(res.headers.get("Cache-Control")).toContain("s-maxage=300");
  });

  it("videos=1 pages through the 15 samples at most 24 per page", async () => {
    installFakeUpstream();
    const first = await get("?videos=1&limit=10&offset=0");
    const second = await get("?videos=1&limit=10&offset=10");
    expect(first.body.data).toHaveLength(10);
    expect(second.body.data).toHaveLength(5);
    const ids = [...first.body.data, ...second.body.data].map((e) => e.id);
    expect(new Set(ids).size).toBe(15);
  });

  it("videos=1 applies muscle display groups, equipment, category, and search in memory", async () => {
    installFakeUpstream();
    const rows = sampleRows();
    const legs = await get("?videos=1&muscle=Legs");
    expect(legs.body.data.map((e) => e.id)).toEqual(
      rows.filter((r) => r.primaryMuscles.includes("quadriceps")).map((r) => r.id)
    );
    expect(legs.body.total).toBe(legs.body.data.length);

    const combo = await get("?videos=1&equipment=barbell&category=yoga");
    expect(combo.body.data.map((e) => e.id)).toEqual(
      rows
        .filter((r) => r.equipment === "barbell" && r.category === "yoga")
        .map((r) => r.id)
    );

    const search = await get("?videos=1&search=plank");
    expect(search.body.data.map((e) => e.id)).toEqual(["Plank"]);
    expectNoLeaks(search.body);
  });

  it("videos=1 past the cap returns [] with demoLimited", async () => {
    installFakeUpstream();
    const { body } = await get("?videos=1&offset=100");
    expect(body.data).toEqual([]);
    expect(body.demoLimited).toBe(true);
  });

  it("offset >= 100 returns [] and demoLimited without calling upstream", async () => {
    const { calls } = installFakeUpstream();
    const { res, body } = await get("?category=strength&limit=100&offset=500");
    expect(res.status).toBe(200);
    expect(body).toEqual({ data: [], total: null, demoLimited: true });
    expect(calls).toHaveLength(0);
  });

  it("unfiltered limit=100 returns at most 24 rows, sanitized", async () => {
    const { calls } = installFakeUpstream();
    const { body } = await get("?limit=100&offset=0");
    expect(body.data.length).toBeLessThanOrEqual(24);
    expect(body.data.length).toBe(24);
    expectNoLeaks(body);
    const upstream = calls.find((c) => c.url.pathname.endsWith("/exercises"))!;
    expect(Number(upstream.url.searchParams.get("limit"))).toBeLessThanOrEqual(24);
  });

  it("the catalog's sample rows keep video; non-sample rows lose it", async () => {
    installFakeUpstream();
    const { body } = await get("?limit=24&offset=0");
    const machine = body.data.find((e) => e.id === "Machine_Bench_Press")!;
    expect(machine.videos).toEqual([]);
    const squat = body.data.find((e) => e.id === "Barbell_Back_Squat")!;
    expect(squat.videos[0].url).toContain("Barbell_Back_Squat.mp4");
  });

  it("limit=200 is clamped to 24", async () => {
    const { calls } = installFakeUpstream();
    const { body } = await get("?limit=200&offset=24");
    expect(body.data).toHaveLength(24);
    const upstream = calls.find((c) => c.url.pathname.endsWith("/exercises"))!;
    expect(upstream.url.searchParams.get("limit")).toBe("24");
  });

  it("offset=96&limit=24 returns at most 4 rows and flags the cap", async () => {
    const { calls } = installFakeUpstream();
    const { body } = await get("?offset=96&limit=24");
    expect(body.data.length).toBeLessThanOrEqual(4);
    expect(body.data).toHaveLength(4);
    expect(body.demoLimited).toBe(true);
    const upstream = calls.find((c) => c.url.pathname.endsWith("/exercises"))!;
    expect(upstream.url.searchParams.get("limit")).toBe("4");
    expect(upstream.url.searchParams.get("offset")).toBe("96");
  });

  it("does not flag the cap when the result set ends before 100", async () => {
    installFakeUpstream();
    // 300-row catalog, search narrows to the 15 samples + nothing else with "squat".
    const { body } = await get("?search=squat&limit=24&offset=0");
    expect(body.demoLimited).toBe(false);
  });

  it("walking every page never yields more than 100 rows total", async () => {
    installFakeUpstream();
    const seen: string[] = [];
    let offset = 0;
    for (let i = 0; i < 20; i++) {
      const { body } = await get(`?limit=24&offset=${offset}`);
      seen.push(...body.data.map((e) => e.id));
      offset += body.data.length;
      if (body.demoLimited || body.data.length === 0) break;
    }
    expect(seen).toHaveLength(100);
    expect(new Set(seen).size).toBe(100);
  });

  it("adversarial query values never break the cap or leak", async () => {
    installFakeUpstream();
    const queries = [
      "?offset=99.5&limit=24",
      "?offset=-10&limit=24",
      "?offset=abc&limit=xyz",
      "?offset=Infinity&limit=24",
      "?offset=1e3&limit=24",
      "?offset=0&limit=Infinity",
      "?offset=0&limit=-5",
      "?offset=0&limit=0",
      "?videos=true&limit=100",
      "?videos=1&videos=0&limit=100",
      "?offset=0&offset=500&limit=24",
    ];
    for (const q of queries) {
      const { res, body } = await get(q);
      expect(res.status, q).toBe(200);
      expect(body.data.length, q).toBeLessThanOrEqual(24);
      expectNoLeaks(body);
    }
    const inf = await get("?offset=Infinity&limit=24");
    expect(inf.body.data).toEqual([]);
    expect(inf.body.demoLimited).toBe(true);
  });

  it("returns 500 (not a leak) when upstream fails", async () => {
    globalThis.fetch = vi.fn(async () =>
      new Response("boom", { status: 502 })
    ) as unknown as typeof fetch;
    const { res, body } = await get("?limit=24");
    expect(res.status).toBe(500);
    expect(body.error).toBeTruthy();
  });

  it("still returns 500 when EXERCISEAPI_KEY is missing", async () => {
    delete process.env.EXERCISEAPI_KEY;
    const { res } = await get("?limit=24");
    expect(res.status).toBe(500);
  });
});

describe("GET /api/list-exercises — hosted demo mode OFF (starter unchanged)", () => {
  it("passes full rows, full text, and every video through", async () => {
    installFakeUpstream();
    const { body } = await get("?limit=24&offset=0");
    expect(body.data).toHaveLength(24);
    expect(body.demoLimited).toBeUndefined();
    const machine = body.data.find((e) => e.id === "Machine_Bench_Press")!;
    expect(machine.instructions.length).toBeGreaterThan(0);
    expect(machine.videos[0].url).toContain("Machine_Bench_Press.mp4");
    expect(machine.overview).toContain(SECRET);
  });

  it("forwards videos=1 upstream as hasVideo=true and keeps the upstream total", async () => {
    const { calls } = installFakeUpstream();
    const { body } = await get("?videos=1&limit=100&offset=0");
    const upstream = calls.find((c) => c.url.pathname.endsWith("/exercises"))!;
    expect(upstream.url.searchParams.get("hasVideo")).toBe("true");
    expect(upstream.url.searchParams.get("limit")).toBe("100");
    expect(body.data).toHaveLength(100);
    expect(body.total).toBe(300);
  });

  it("does not cap deep offsets", async () => {
    installFakeUpstream();
    const { body } = await get("?category=strength&limit=24&offset=200");
    expect(body.data.length).toBe(24);
    expect(body.demoLimited).toBeUndefined();
  });

  it("ignores HOSTED_DEMO_MODE values other than '1'", async () => {
    process.env.HOSTED_DEMO_MODE = "true";
    installFakeUpstream();
    const { body } = await get("?limit=24&offset=0");
    const machine = body.data.find((e) => e.id === "Machine_Bench_Press")!;
    expect(machine.videos).toHaveLength(1);
  });
});
