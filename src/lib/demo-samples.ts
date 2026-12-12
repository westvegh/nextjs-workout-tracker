import { unstable_cache } from "next/cache";
import { fetchExercise } from "@/lib/exercise-api/client";
import type { ApiExercise } from "@/lib/exercise-api/types";
import { DEMO_SAMPLE_VIDEO_IDS } from "@/lib/demo-gate";

/**
 * Uncached loader for the 15 hosted-demo sample exercises. Exported for unit
 * tests; app code should call fetchDemoSampleExercises().
 *
 * Rows that 404 upstream or no longer have a video are dropped, so every row
 * returned is guaranteed to play. A transport error rejects the whole load
 * on purpose: unstable_cache does not store rejections, so a brief upstream
 * outage cannot pin a short or empty sample list in the cache for an hour.
 */
export async function loadDemoSampleExercises(
  fetchOne: (id: string) => Promise<ApiExercise | null> = fetchExercise
): Promise<ApiExercise[]> {
  const rows = await Promise.all(DEMO_SAMPLE_VIDEO_IDS.map((id) => fetchOne(id)));
  return rows.filter(
    (ex): ex is ApiExercise =>
      !!ex &&
      (DEMO_SAMPLE_VIDEO_IDS as readonly string[]).includes(ex.id) &&
      Array.isArray(ex.videos) &&
      ex.videos.length > 0 &&
      typeof ex.videos[0]?.url === "string" &&
      ex.videos[0].url.length > 0
  );
}

const cachedLoader = unstable_cache(
  () => loadDemoSampleExercises(),
  ["demo-sample-exercises-v1"],
  { revalidate: 3600, tags: ["exerciseapi-exercises"] }
);

/**
 * 1h-cached sample loader. Returns full upstream rows: callers must pass them
 * through sanitizeExerciseForList / sanitizeExerciseForDetail before they
 * reach the browser.
 */
export async function fetchDemoSampleExercises(): Promise<ApiExercise[]> {
  return cachedLoader();
}
