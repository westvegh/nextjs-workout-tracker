"use client";

import { ArrowUpRight, Dumbbell, Search as SearchIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";

import { ExerciseCard } from "@/components/exercise-card";
import { ExerciseFilters } from "@/components/exercise-filters";
import type { ExerciseFiltersValue } from "@/components/exercise-filters";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/empty-state";
import { useExerciseFavorites } from "@/lib/exercise-favorites";
import { useIntersection } from "@/lib/use-intersection";
import type { ApiExercise } from "@/lib/exercise-api/types";
import {
  DEMO_API_KEY_URL,
  DEMO_MAX_PAGINATION_DEPTH,
  DEMO_SAMPLE_VIDEO_COUNT,
} from "@/lib/demo-gate";

const PAGE_SIZE = 24;

interface ExerciseBrowserProps {
  muscles: string[];
  equipment: string[];
  categories: string[];
  initialExercises: ApiExercise[];
  initialTotal: number | null;
  initialFilters: ExerciseFiltersValue;
  /** Raw URL for the client-side "load more" endpoint. Server hands this off
   *  since the exerciseapi key is server-only. */
  fetchPath: string;
  /** Hosted demo (HOSTED_DEMO_MODE=1): sample-video scope + 100-result cap. */
  demoMode?: boolean;
}

export function ExerciseBrowser({
  muscles,
  equipment,
  categories,
  initialExercises,
  initialTotal,
  initialFilters,
  fetchPath,
  demoMode = false,
}: ExerciseBrowserProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<ExerciseFiltersValue>(initialFilters);
  const [exercises, setExercises] = useState<ApiExercise[]>(initialExercises);
  const [offset, setOffset] = useState<number>(initialExercises.length);
  const [hasMore, setHasMore] = useState<boolean>(
    initialExercises.length >= PAGE_SIZE && !filters.favorites
  );
  const [loadingMore, setLoadingMore] = useState(false);
  // Hosted demo: true once the list reached the demo cap and more results
  // exist upstream. Stops infinite scroll and shows the API-key callout.
  const [demoLimited, setDemoLimited] = useState(false);
  const total = initialTotal;
  const loadMoreAbortRef = useRef<AbortController | null>(null);
  const { favorites, hydrated: favsHydrated } = useExerciseFavorites();

  // When filters change, push to URL and rely on the server component to
  // refetch + rehydrate initialExercises. The filters prop will come back in
  // on the next render and we reset local pagination state. Multi-select chips
  // are sent as repeated query params (?muscle=adductors&muscle=neck) so the
  // server can OR within each filter category and AND across categories.
  const applyFilters = useCallback(
    (next: ExerciseFiltersValue) => {
      setFilters(next);
      const params = new URLSearchParams();
      if (next.search) params.set("search", next.search);
      for (const m of next.muscles) params.append("muscle", m);
      for (const e of next.equipment) params.append("equipment", e);
      for (const c of next.categories) params.append("category", c);
      if (next.videos) params.set("videos", "1");
      if (next.favorites) params.set("favorites", "1");
      const qs = params.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router]
  );

  // When server re-renders with fresh initialExercises / initialFilters (URL
  // changed, Back/Forward, or router.refresh), abort any in-flight loadMore
  // and reset local state so stale rows or filters never leak across views.
  const isFirstRender = useRef(true);
  const searchKey = searchParams.toString();
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    setLoadingMore(false);
    setFilters(initialFilters);
    setExercises(initialExercises);
    setOffset(initialExercises.length);
    setHasMore(
      initialExercises.length >= PAGE_SIZE && !initialFilters.favorites
    );
    setDemoLimited(false);
  }, [searchKey, initialExercises, initialFilters]);

  useEffect(() => {
    return () => {
      loadMoreAbortRef.current?.abort();
    };
  }, []);

  // Infinite scroll sentinel.
  const { setRef: sentinelRef, isIntersecting: sentinelIntersecting } =
    useIntersection({ rootMargin: "400px" });
  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || filters.favorites) return;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams();
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));
      if (filters.search) params.set("search", filters.search);
      for (const m of filters.muscles) params.append("muscle", m);
      for (const e of filters.equipment) params.append("equipment", e);
      for (const c of filters.categories) params.append("category", c);
      if (filters.videos) params.set("videos", "1");
      const resp = await fetch(`${fetchPath}?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!resp.ok) throw new Error(`load failed: ${resp.status}`);
      const body: {
        data: ApiExercise[];
        total?: number | null;
        demoLimited?: boolean;
      } = await resp.json();
      if (controller.signal.aborted) return;
      const fetched = Array.isArray(body.data) ? body.data : [];
      setExercises((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        const unique = fetched.filter((e) => !seen.has(e.id));
        return unique.length > 0 ? [...prev, ...unique] : prev;
      });
      setOffset((prev) => prev + fetched.length);
      const nextOffset = offset + fetched.length;
      const reachedDemoCap =
        demoMode && nextOffset >= DEMO_MAX_PAGINATION_DEPTH;
      if (demoMode && body.demoLimited === true) {
        setDemoLimited(true);
        setHasMore(false);
      } else if (reachedDemoCap) {
        // Older/edge responses without the flag: infer from the total.
        const more =
          body.total === undefined ||
          body.total === null ||
          body.total > DEMO_MAX_PAGINATION_DEPTH;
        setDemoLimited(more);
        setHasMore(false);
      } else {
        setHasMore(fetched.length >= PAGE_SIZE);
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return;
      toast.error("Could not load more exercises.");
      setHasMore(false);
      console.error(err);
    } finally {
      if (loadMoreAbortRef.current === controller) {
        setLoadingMore(false);
      }
    }
  }, [
    demoMode,
    fetchPath,
    filters.categories,
    filters.equipment,
    filters.favorites,
    filters.muscles,
    filters.search,
    filters.videos,
    hasMore,
    loadingMore,
    offset,
  ]);

  useEffect(() => {
    if (sentinelIntersecting) {
      // setState happens inside loadMore. The rule is flagging the transitive
      // call; this is exactly what infinite scroll is supposed to do.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void loadMore();
    }
  }, [sentinelIntersecting, loadMore]);

  // Server now handles muscle/equipment/category multi-chip filtering with
  // proper OR-within / AND-across semantics. Only favorites is still client-
  // side because that state lives in localStorage.
  const visible = useMemo(() => {
    if (!filters.favorites) return exercises;
    return exercises.filter((ex) => favorites.has(ex.id));
  }, [exercises, favorites, filters.favorites]);

  // In favorites mode we need to fetch more pages until we have enough
  // matches or the catalog runs out. Kick that off reactively.
  useEffect(() => {
    if (!filters.favorites) return;
    if (!favsHydrated) return;
    if (visible.length >= 24) return;
    if (!hasMore && exercises.length > 0) return;
    // Borrow loadMore to keep fetching until we fill the page or exhaust.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadMore();
  }, [
    filters.favorites,
    favsHydrated,
    visible.length,
    hasMore,
    exercises.length,
    loadMore,
  ]);

  const noResults = visible.length === 0 && !loadingMore;

  return (
    <>
      <div className="mt-8">
        <ExerciseFilters
          muscles={muscles}
          equipment={equipment}
          categories={categories}
          value={filters}
          onChange={applyFilters}
          favoritesAvailable={favsHydrated && favorites.size > 0}
        />
      </div>

      {total !== null || (demoMode && filters.videos) ? (
        <p className="mt-6 text-xs text-muted-foreground">
          {total !== null
            ? filters.favorites
              ? `${favorites.size} favorite${favorites.size === 1 ? "" : "s"}`
              : `${total.toLocaleString()} total`
            : null}
          {demoMode && filters.videos && !filters.favorites ? (
            <>
              {total !== null ? (
                <span className="mx-1.5" aria-hidden="true">
                  &middot;
                </span>
              ) : null}
              The live demo includes {DEMO_SAMPLE_VIDEO_COUNT} sample videos.
            </>
          ) : null}
        </p>
      ) : null}

      {noResults ? (
        <EmptyState
          icon={filters.favorites ? Dumbbell : SearchIcon}
          title={
            filters.favorites ? "No favorites yet" : "No exercises match"
          }
          description={
            filters.favorites
              ? "Tap the star on any exercise card to save it here."
              : "Try a different combination, like chest or barbell."
          }
          actionLabel="Clear filters"
          onAction={() =>
            applyFilters({
              search: "",
              muscles: [],
              equipment: [],
              categories: [],
              videos: false,
              favorites: false,
            })
          }
          className="mt-10"
        />
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((exercise) => (
            <ExerciseCard
              key={exercise.id}
              exercise={exercise}
              demoMode={demoMode}
            />
          ))}
        </div>
      )}

      {/* Sentinel + loading row. Invisible but measured. */}
      <div ref={sentinelRef} className="h-1" aria-hidden="true" />
      {loadingMore ? (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <ExerciseCardSkeleton key={i} />
          ))}
        </div>
      ) : null}
      {demoMode && demoLimited ? (
        <DemoLimitCallout />
      ) : !hasMore && exercises.length > 0 && !filters.favorites ? (
        <p className="mt-10 text-center text-xs text-muted-foreground">
          {demoMode ? "End of results." : "End of catalog."}
        </p>
      ) : null}
    </>
  );
}

function DemoLimitCallout() {
  return (
    <div
      className="mt-10 rounded-lg border bg-card p-6 text-center"
      data-testid="demo-limit-callout"
    >
      <p className="text-sm font-medium text-foreground">
        Live demo preview is capped at {DEMO_MAX_PAGINATION_DEPTH} results.
      </p>
      <p className="mt-1 text-sm text-muted-foreground">
        Your own key unlocks the full catalog.
      </p>
      <a
        href={DEMO_API_KEY_URL}
        target="_blank"
        rel="noreferrer"
        className="mt-4 inline-flex items-center gap-1 text-sm font-medium text-foreground underline-offset-4 hover:underline"
      >
        Get an API key at exerciseapi.dev
        <ArrowUpRight className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

export function ExerciseCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <Skeleton className="aspect-video w-full rounded-none" />
      <div className="p-5">
        <Skeleton className="h-4 w-3/4" />
        <div className="mt-3 flex gap-1.5">
          <Skeleton className="h-5 w-16 rounded-full" />
          <Skeleton className="h-5 w-20 rounded-full" />
        </div>
        <Skeleton className="mt-4 h-3 w-32" />
      </div>
    </div>
  );
}

export function ExerciseGridSkeleton({ count = 9 }: { count?: number }) {
  return (
    <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <ExerciseCardSkeleton key={i} />
      ))}
    </div>
  );
}
