import { describe, expect, it, vi } from "vitest";
import { DEMO_SAMPLE_VIDEO_IDS } from "./demo-gate";
import { loadDemoSampleExercises } from "./demo-samples";
import { fakeExercise } from "@/test-utils/fake-upstream";

describe("loadDemoSampleExercises", () => {
  it("fetches exactly the 15 sample IDs, in order", async () => {
    const fetchOne = vi.fn(async (id: string) => fakeExercise(id));
    const rows = await loadDemoSampleExercises(fetchOne);
    expect(fetchOne.mock.calls.map(([id]) => id)).toEqual([...DEMO_SAMPLE_VIDEO_IDS]);
    expect(rows.map((r) => r.id)).toEqual([...DEMO_SAMPLE_VIDEO_IDS]);
  });

  it("drops 404s and rows without a video", async () => {
    const rows = await loadDemoSampleExercises(async (id) => {
      if (id === "Plank") return null;
      if (id === "Pushups") return fakeExercise(id, { videos: [] });
      return fakeExercise(id);
    });
    expect(rows).toHaveLength(13);
    expect(rows.map((r) => r.id)).not.toContain("Plank");
    expect(rows.map((r) => r.id)).not.toContain("Pushups");
  });

  it("drops a row whose upstream ID is not a sample ID", async () => {
    const rows = await loadDemoSampleExercises(async (id) =>
      id === "Plank" ? fakeExercise("Machine_Bench_Press") : fakeExercise(id)
    );
    expect(rows.map((r) => r.id)).not.toContain("Machine_Bench_Press");
    expect(rows).toHaveLength(14);
  });

  it("rejects on a transport error so the cache never stores a short list", async () => {
    await expect(
      loadDemoSampleExercises(async (id) => {
        if (id === "Plank") throw new Error("upstream 503");
        return fakeExercise(id);
      })
    ).rejects.toThrow("upstream 503");
  });
});
