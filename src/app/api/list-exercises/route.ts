import { NextResponse } from "next/server";
import { searchAndPaginate, fetchExercisesThrough } from "@/lib/exercise-search";
import { fetchMuscleGroups } from "@/lib/exercise-api/client";
import { fetchDemoSampleExercises } from "@/lib/demo-samples";
import {
  DEMO_MAX_PAGINATION_DEPTH,
  demoListWindow,
  filterDemoSampleExercises,
  isHostedDemoMode,
  sanitizeExerciseForList,
} from "@/lib/demo-gate";

const PAGE_SIZE = 24;

const DEMO_CACHE_HEADERS = {
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
};

/**
 * Infinite-scroll endpoint for the /exercises library. Mirrors the server
 * component's initial fetch + filter logic so the client list continues to
 * feel identical as the visitor scrolls.
 *
 * Query params:
 *   limit, offset — passthrough to the upstream exerciseapi.dev.
 *   search, muscle, equipment, category — passthrough filters.
 *   videos=1 — maps to upstream ?hasVideo=true (exercise-api migration 030);
 *     returns only video-backed exercises with an honest total.
 *
 * Response: { data: ApiExercise[], total } — client code slices to PAGE_SIZE.
 *
 * Hosted demo (HOSTED_DEMO_MODE=1): see handleDemo below. Responses also
 * carry `demoLimited` so the client can stop scrolling cleanly at the cap.
 */
export async function GET(request: Request) {
  if (!process.env.EXERCISEAPI_KEY) {
    return NextResponse.json(
      { error: "EXERCISEAPI_KEY is not set" },
      { status: 500 }
    );
  }

  const { searchParams } = new URL(request.url);
  const offset = Math.max(0, Number(searchParams.get("offset") ?? 0) || 0);
  const hasVideoFilter = searchParams.get("videos") === "1";
  const limit = Math.max(
    1,
    Math.min(Number(searchParams.get("limit") ?? PAGE_SIZE) || PAGE_SIZE, 200)
  );
  const search = searchParams.get("search") ?? undefined;
  // Multi-select: client sends ?muscle=adductors&muscle=neck. getAll() handles it.
  const muscles = searchParams.getAll("muscle").filter(Boolean);
  const equipment = searchParams.getAll("equipment").filter(Boolean);
  const categories = searchParams.getAll("category").filter(Boolean);

  if (isHostedDemoMode()) {
    return handleDemo({
      offset,
      limit,
      hasVideoFilter,
      search,
      muscles,
      equipment,
      categories,
    });
  }

  try {
    // Any active filter goes through searchAndPaginate (upstream handles
    // search + multi-value muscle/equipment/category). Unfiltered reads use
    // the passthrough for parity with the page's initial load.
    const needsFilter = !!(
      search ||
      muscles.length ||
      equipment.length ||
      categories.length ||
      hasVideoFilter
    );
    if (needsFilter) {
      const result = await searchAndPaginate(
        {
          search,
          muscles,
          equipment,
          categories,
          hasVideo: hasVideoFilter,
        },
        limit,
        offset
      );
      return NextResponse.json({ data: result.data, total: result.total });
    }
    const result = await fetchExercisesThrough(limit, offset);
    return NextResponse.json({
      data: result.data.slice(0, PAGE_SIZE),
      total: result.total,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "List failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

interface DemoListRequest {
  offset: number;
  limit: number;
  hasVideoFilter: boolean;
  search: string | undefined;
  muscles: string[];
  equipment: string[];
  categories: string[];
}

/**
 * Hosted demo list:
 *   - videos=1 scopes to the 15 sample-video exercises, filtered in memory.
 *   - Everything else is capped at DEMO_MAX_PAGINATION_DEPTH results total
 *     (offset + limit) with at most DEMO_MAX_LIST_LIMIT per page.
 *   - Every row is sanitized: no long-form text, and video URLs only for the
 *     sample IDs.
 */
async function handleDemo(req: DemoListRequest) {
  const filters = {
    search: req.search,
    muscles: req.muscles,
    equipment: req.equipment,
    categories: req.categories,
  };
  const page = demoListWindow(req.offset, req.limit);

  try {
    if (req.hasVideoFilter) {
      const [samples, groups] = await Promise.all([
        fetchDemoSampleExercises(),
        fetchMuscleGroups().catch(() => ({})),
      ]);
      const filtered = filterDemoSampleExercises(samples, filters, groups);
      if (!page) {
        return NextResponse.json(
          { data: [], total: filtered.length, demoLimited: true },
          { headers: DEMO_CACHE_HEADERS }
        );
      }
      const data = filtered
        .slice(page.offset, page.offset + page.limit)
        .map(sanitizeExerciseForList);
      return NextResponse.json(
        { data, total: filtered.length, demoLimited: false },
        { headers: DEMO_CACHE_HEADERS }
      );
    }

    if (!page) {
      return NextResponse.json(
        { data: [], total: null, demoLimited: true },
        { headers: DEMO_CACHE_HEADERS }
      );
    }

    const needsFilter = !!(
      filters.search ||
      filters.muscles.length ||
      filters.equipment.length ||
      filters.categories.length
    );
    const result = needsFilter
      ? await searchAndPaginate(filters, page.limit, page.offset)
      : await fetchExercisesThrough(page.limit, page.offset);
    const data = result.data.slice(0, page.limit).map(sanitizeExerciseForList);
    const demoLimited =
      page.offset + data.length >= DEMO_MAX_PAGINATION_DEPTH &&
      (result.total === null || result.total > DEMO_MAX_PAGINATION_DEPTH);
    return NextResponse.json(
      { data, total: result.total, demoLimited },
      { headers: DEMO_CACHE_HEADERS }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "List failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
