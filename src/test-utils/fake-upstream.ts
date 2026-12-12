import { vi } from "vitest";
import type { ApiExercise } from "@/lib/exercise-api/types";
import { DEMO_SAMPLE_VIDEO_IDS } from "@/lib/demo-gate";

/**
 * Test-only fake of the exerciseapi.dev upstream. Every row carries
 * recognizable long-form text and a CDN video URL, so a test can assert that
 * neither string appears anywhere in a response or rendered page.
 */

export const SECRET = "SECRET-LONG-FORM-TEXT";
export const CDN_VIDEO_HOST = "cdn.exerciseapi.dev/videos";

export function fakeExercise(
  id: string,
  overrides: Partial<ApiExercise> = {}
): ApiExercise {
  return {
    id,
    name: id.replace(/_/g, " "),
    keywords: [`${SECRET} keyword ${id}`],
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps"],
    equipment: "barbell",
    force: "push",
    level: "intermediate",
    mechanic: "compound",
    category: "strength",
    instructions: [`${SECRET} step one for ${id}`, `${SECRET} step two`],
    exerciseTips: [`${SECRET} tip for ${id}`],
    commonMistakes: [`${SECRET} mistake for ${id}`],
    safetyInfo: `${SECRET} safety for ${id}`,
    overview: `${SECRET} overview for ${id}`,
    variations: [`${SECRET} variation for ${id}`],
    images: [`https://cdn.exerciseapi.dev/images/${id}.jpg`],
    videos: [
      {
        url: `https://${CDN_VIDEO_HOST}/${id}.mp4`,
        format: "mp4",
        resolution: "1080p",
        aspectRatio: "16:9",
        durationSeconds: 8,
      },
    ],
    ...overrides,
  };
}

/** The 15 sample rows, with varied muscles/equipment for filter tests. */
export function sampleRows(): ApiExercise[] {
  return DEMO_SAMPLE_VIDEO_IDS.map((id, i) =>
    fakeExercise(id, {
      primaryMuscles: [i % 3 === 0 ? "quadriceps" : i % 3 === 1 ? "chest" : "abdominals"],
      equipment: i % 2 === 0 ? "barbell" : "body only",
      category: i % 4 === 0 ? "yoga" : "strength",
    })
  );
}

/**
 * Catalog of `size` rows. Every row has a video, so any non-sample video URL
 * in output is a leak. Includes the sample IDs and Machine_Bench_Press.
 */
export function fakeCatalog(size = 300): ApiExercise[] {
  const rows: ApiExercise[] = [fakeExercise("Machine_Bench_Press"), ...sampleRows()];
  for (let i = rows.length; i < size; i++) {
    rows.push(fakeExercise(`Catalog_Exercise_${String(i).padStart(4, "0")}`));
  }
  return rows;
}

export interface UpstreamCall {
  url: URL;
}

export function installFakeUpstream(catalog: ApiExercise[] = fakeCatalog()) {
  const calls: UpstreamCall[] = [];
  const byId = new Map(catalog.map((ex) => [ex.id, ex]));
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });

  const mock = vi.fn(async (input: RequestInfo | URL) => {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : (input as Request).url;
    const url = new URL(raw);
    calls.push({ url });
    const path = url.pathname.replace(/^\/v1/, "");

    if (path === "/muscles") {
      return json({
        data: [
          { displayGroup: "Chest", muscles: ["chest"] },
          { displayGroup: "Legs", muscles: ["quadriceps", "hamstrings"] },
          { displayGroup: "Core", muscles: ["abdominals"] },
        ],
      });
    }
    if (path === "/equipment") return json({ data: ["barbell", "body only"] });
    if (path === "/categories") {
      return json({ data: [{ category: "strength" }, { category: "yoga" }] });
    }
    const detail = path.match(/^\/exercises\/(.+)$/);
    if (detail) {
      const ex = byId.get(decodeURIComponent(detail[1]));
      return ex ? json({ data: ex }) : json({ error: { code: "NOT_FOUND" } }, 404);
    }
    if (path === "/exercises") {
      const limit = Number(url.searchParams.get("limit") ?? 100);
      const offset = Number(url.searchParams.get("offset") ?? 0);
      let rows = catalog;
      if (url.searchParams.get("hasVideo") === "true") {
        rows = rows.filter((r) => r.videos.length > 0);
      }
      const search = url.searchParams.get("search");
      if (search) {
        rows = rows.filter((r) => r.name.toLowerCase().includes(search.toLowerCase()));
      }
      const categories = url.searchParams.getAll("category");
      if (categories.length) rows = rows.filter((r) => categories.includes(r.category));
      return json({
        data: rows.slice(offset, offset + limit),
        total: rows.length,
        limit,
        offset,
      });
    }
    return json({ error: "unhandled" }, 500);
  });
  globalThis.fetch = mock as unknown as typeof fetch;
  return { mock, calls };
}

/**
 * Recursively collect every string in a value (for leak scans). Handles React
 * element trees: only `props` of an element are walked, and cycles are cut.
 */
export function allStrings(
  value: unknown,
  out: string[] = [],
  seen: WeakSet<object> = new WeakSet()
): string[] {
  if (typeof value === "string") {
    out.push(value);
    return out;
  }
  if (!value || typeof value !== "object") return out;
  if (seen.has(value)) return out;
  seen.add(value);
  if (Array.isArray(value)) {
    value.forEach((v) => allStrings(v, out, seen));
    return out;
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj.$$typeof === "symbol" && "props" in obj) {
    return allStrings(obj.props, out, seen);
  }
  Object.values(obj).forEach((v) => allStrings(v, out, seen));
  return out;
}
