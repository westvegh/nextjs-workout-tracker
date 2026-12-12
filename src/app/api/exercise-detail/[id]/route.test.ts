import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_SAMPLE_VIDEO_IDS } from "@/lib/demo-gate";
import { fakeExercise, installFakeUpstream } from "@/test-utils/fake-upstream";

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;

async function get(id: string) {
  const { GET } = await import("./route");
  const res = await GET(new Request(`http://localhost/api/exercise-detail/${id}`), {
    params: Promise.resolve({ id }),
  });
  return { res, body: (await res.json()) as Record<string, unknown> };
}

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, EXERCISEAPI_KEY: "test-key" };
  delete process.env.HOSTED_DEMO_MODE;
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  process.env = { ...ORIGINAL_ENV };
});

describe("GET /api/exercise-detail/[id] — hosted demo mode ON", () => {
  beforeEach(() => {
    process.env.HOSTED_DEMO_MODE = "1";
  });

  it("gates a non-sample ID that has a video", async () => {
    installFakeUpstream();
    const { res, body } = await get("Machine_Bench_Press");
    expect(res.status).toBe(200);
    expect(body).toEqual({
      name: "Machine Bench Press",
      videoUrl: null,
      demoGated: true,
    });
  });

  it("marks a non-sample ID without a video as gated too (no existence leak)", async () => {
    installFakeUpstream([fakeExercise("No_Video_Here", { videos: [] })]);
    const { body } = await get("No_Video_Here");
    expect(body).toEqual({ name: "No Video Here", videoUrl: null, demoGated: true });
  });

  it("returns the real URL for every sample ID", async () => {
    installFakeUpstream();
    for (const id of DEMO_SAMPLE_VIDEO_IDS) {
      const { body } = await get(id);
      expect(body.videoUrl).toBe(`https://cdn.exerciseapi.dev/videos/${id}.mp4`);
      expect(body.demoGated).toBeUndefined();
    }
  });

  it("returns 404 for an unknown ID", async () => {
    installFakeUpstream();
    const { res } = await get("Does_Not_Exist");
    expect(res.status).toBe(404);
  });

  it("gates by the upstream record's ID, not the requested string", async () => {
    // Upstream resolves a case variant to a non-sample record: still gated.
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ data: fakeExercise("Machine_Bench_Press") }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    ) as unknown as typeof fetch;
    const { body } = await get("Barbell_Back_Squat");
    expect(body.videoUrl).toBeNull();
    expect(body.demoGated).toBe(true);
  });

  it("near-miss IDs never unlock a video", async () => {
    installFakeUpstream([
      fakeExercise("barbell_back_squat"),
      fakeExercise("Barbell_Back_Squat "),
    ]);
    for (const id of ["barbell_back_squat", "Barbell_Back_Squat "]) {
      const { body } = await get(id);
      expect(body.videoUrl).toBeNull();
      expect(body.demoGated).toBe(true);
    }
  });
});

describe("GET /api/exercise-detail/[id] — hosted demo mode OFF", () => {
  it("returns the video URL for any exercise", async () => {
    installFakeUpstream();
    const { body } = await get("Machine_Bench_Press");
    expect(body).toEqual({
      name: "Machine Bench Press",
      videoUrl: "https://cdn.exerciseapi.dev/videos/Machine_Bench_Press.mp4",
    });
  });

  it("returns videoUrl null without demoGated when no video exists", async () => {
    installFakeUpstream([fakeExercise("No_Video_Here", { videos: [] })]);
    const { body } = await get("No_Video_Here");
    expect(body).toEqual({ name: "No Video Here", videoUrl: null });
  });

  it("returns 500 when EXERCISEAPI_KEY is missing", async () => {
    delete process.env.EXERCISEAPI_KEY;
    const { res } = await get("Machine_Bench_Press");
    expect(res.status).toBe(500);
  });
});
