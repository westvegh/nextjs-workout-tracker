import {
  fetchCategories,
  fetchEquipment,
  fetchMuscleGroups,
  fetchMuscles,
} from "@/lib/exercise-api/client";
import { fetchDemoSampleExercises } from "@/lib/demo-samples";
import {
  filterDemoSampleExercises,
  isHostedDemoMode,
  sanitizeExerciseForList,
} from "@/lib/demo-gate";
import {
  fetchExercisesThrough,
  searchAndPaginate,
} from "@/lib/exercise-search";
import type { ApiExercise } from "@/lib/exercise-api/types";
import { ExerciseBrowser } from "@/components/exercise-browser";
import { SetupBanner } from "@/components/setup-banner";
import { DemoFooterCta } from "@/components/demo-footer-cta";

// searchParams forces dynamic rendering; this still helps the unfiltered
// first-load path and documents cache intent. The underlying fetch layer
// (lib/exercise-api/client.ts) is what actually moves the needle.
export const revalidate = 60;

const PAGE_SIZE = 24;

type SearchParams = Promise<{
  search?: string;
  muscle?: string | string[];
  equipment?: string | string[];
  category?: string | string[];
  offset?: string;
  videos?: string;
  favorites?: string;
}>;

interface ExercisesPageProps {
  searchParams: SearchParams;
}

function toArray(v: string | string[] | undefined): string[] {
  if (!v) return [];
  return (Array.isArray(v) ? v : [v]).filter(Boolean);
}

export default async function ExercisesPage({
  searchParams,
}: ExercisesPageProps) {
  const params = await searchParams;
  const hasVideoFilter = params.videos === "1";
  const favoritesFilter = params.favorites === "1";
  const muscleParams = toArray(params.muscle);
  const equipmentParams = toArray(params.equipment);
  const categoryParams = toArray(params.category);

  if (!process.env.EXERCISEAPI_KEY) {
    return (
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
        <h1 className="text-3xl font-semibold tracking-tight">Exercises</h1>
        <div className="mt-8">
          <SetupBanner
            title="Exercise API key missing"
            envVar="EXERCISEAPI_KEY"
            description={
              <>
                Get yours at{" "}
                <a
                  href="https://exerciseapi.dev/dashboard"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline-offset-4 hover:underline"
                >
                  exerciseapi.dev/dashboard
                </a>
                .
              </>
            }
          />
        </div>
      </main>
    );
  }

  let initialExercises: ApiExercise[] = [];
  let total: number | null = null;
  let muscles: string[] = [];
  let equipment: string[] = [];
  let categories: string[] = [];
  let loadError: string | null = null;

  const demoMode = isHostedDemoMode();

  try {
    // Any active filter goes through searchAndPaginate (upstream handles the
    // search + multi-value filters). No filters → direct API passthrough.
    const hasAnyFilter = !!(
      params.search ||
      muscleParams.length ||
      equipmentParams.length ||
      categoryParams.length ||
      hasVideoFilter
    );
    const exercisesPromise: Promise<{
      data: ApiExercise[];
      total: number | null;
    }> = demoMode
      ? loadDemoFirstPage({
          search: params.search,
          muscles: muscleParams,
          equipment: equipmentParams,
          categories: categoryParams,
          hasVideo: hasVideoFilter,
        })
      : hasAnyFilter
      ? searchAndPaginate(
          {
            search: params.search,
            muscles: muscleParams,
            equipment: equipmentParams,
            categories: categoryParams,
            hasVideo: hasVideoFilter,
          },
          PAGE_SIZE,
          0
        )
      : fetchExercisesThrough(PAGE_SIZE, 0);

    const [exercisesResp, musclesResp, equipmentResp, categoriesResp] =
      await Promise.all([
        exercisesPromise,
        fetchMuscles(),
        fetchEquipment(),
        fetchCategories(),
      ]);
    total = exercisesResp.total;
    initialExercises = exercisesResp.data.slice(0, PAGE_SIZE);
    muscles = musclesResp;
    equipment = equipmentResp;
    categories = categoriesResp;
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "Failed to load exercises.";
  }

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Exercises</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Browse the full exerciseapi.dev catalog.
          </p>
        </div>
      </div>

      {loadError ? (
        <div className="mt-10 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          {loadError}
        </div>
      ) : (
        <ExerciseBrowser
          muscles={muscles}
          equipment={equipment}
          categories={categories}
          initialExercises={initialExercises}
          initialTotal={total}
          initialFilters={{
            search: params.search ?? "",
            muscles: muscleParams,
            equipment: equipmentParams,
            categories: categoryParams,
            videos: hasVideoFilter,
            favorites: favoritesFilter,
          }}
          fetchPath="/api/list-exercises"
          demoMode={demoMode}
        />
      )}

      <DemoFooterCta />
    </main>
  );
}

/**
 * Hosted demo first page. Everything handed to the client component is
 * sanitized here, so the RSC payload never carries long-form text or
 * non-sample video URLs. "Has video" scopes to the sample-video set.
 */
async function loadDemoFirstPage(filters: {
  search?: string;
  muscles: string[];
  equipment: string[];
  categories: string[];
  hasVideo: boolean;
}): Promise<{ data: ApiExercise[]; total: number | null }> {
  if (filters.hasVideo) {
    const [samples, groups] = await Promise.all([
      fetchDemoSampleExercises(),
      fetchMuscleGroups().catch(() => ({})),
    ]);
    const filtered = filterDemoSampleExercises(samples, filters, groups);
    return {
      data: filtered.slice(0, PAGE_SIZE).map(sanitizeExerciseForList),
      total: filtered.length,
    };
  }
  const hasAnyFilter = !!(
    filters.search ||
    filters.muscles.length ||
    filters.equipment.length ||
    filters.categories.length
  );
  const result = hasAnyFilter
    ? await searchAndPaginate(
        {
          search: filters.search,
          muscles: filters.muscles,
          equipment: filters.equipment,
          categories: filters.categories,
        },
        PAGE_SIZE,
        0
      )
    : await fetchExercisesThrough(PAGE_SIZE, 0);
  return {
    data: result.data.slice(0, PAGE_SIZE).map(sanitizeExerciseForList),
    total: result.total,
  };
}
