import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import type { ApiExercise } from "@/lib/exercise-api/types";
import type { ExerciseFiltersValue } from "./exercise-filters";

const intersecting = { value: false };

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/exercises",
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock("@/lib/use-intersection", () => ({
  useIntersection: () => ({
    setRef: () => {},
    isIntersecting: intersecting.value,
  }),
}));

vi.mock("@/lib/posthog/events", () => ({
  track: new Proxy({}, { get: () => () => {} }),
}));

const ORIGINAL_FETCH = globalThis.fetch;

function row(id: string, withVideo = false): ApiExercise {
  return {
    id,
    name: id,
    keywords: [],
    primaryMuscles: ["chest"],
    secondaryMuscles: [],
    equipment: "barbell",
    force: null,
    level: "beginner",
    mechanic: null,
    category: "strength",
    instructions: [],
    exerciseTips: [],
    commonMistakes: [],
    safetyInfo: "",
    overview: "",
    variations: [],
    images: [],
    videos: withVideo
      ? [
          {
            url: `https://cdn.example/${id}.mp4`,
            format: "mp4",
            resolution: "1080p",
            aspectRatio: "16:9",
            durationSeconds: 5,
          },
        ]
      : [],
  };
}

const NO_FILTERS: ExerciseFiltersValue = {
  search: "",
  muscles: [],
  equipment: [],
  categories: [],
  videos: false,
  favorites: false,
};

async function renderBrowser(props: {
  initial: ApiExercise[];
  total: number | null;
  filters?: Partial<ExerciseFiltersValue>;
  demoMode?: boolean;
}) {
  const { ExerciseBrowser } = await import("./exercise-browser");
  return render(
    <ExerciseBrowser
      muscles={[]}
      equipment={[]}
      categories={[]}
      initialExercises={props.initial}
      initialTotal={props.total}
      initialFilters={{ ...NO_FILTERS, ...props.filters }}
      fetchPath="/api/list-exercises"
      demoMode={props.demoMode}
    />
  );
}

function pageOf(start: number, count: number): ApiExercise[] {
  return Array.from({ length: count }, (_, i) => row(`Ex_${start + i}`));
}

beforeEach(() => {
  localStorage.clear();
  // Skip the first-visit "Has video" auto-toggle.
  localStorage.setItem("wt_visited_exercises_v1", "1");
  intersecting.value = false;
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  vi.restoreAllMocks();
});

describe("ExerciseBrowser — hosted demo", () => {
  it("cards without a video say 'Demo preview', not 'Video coming soon'", async () => {
    await renderBrowser({ initial: [row("A"), row("B", true)], total: 2, demoMode: true });
    expect(screen.getAllByText("Demo preview")).toHaveLength(1);
    expect(screen.queryByText("Video coming soon")).toBeNull();
  });

  it("Has video in demo mode shows the sample-videos note beside the count", async () => {
    await renderBrowser({
      initial: [row("A", true)],
      total: 1,
      filters: { videos: true },
      demoMode: true,
    });
    expect(screen.getByText(/1 total/)).toBeTruthy();
    expect(screen.getByText(/The live demo includes 15 sample videos\./)).toBeTruthy();
  });

  it("stops at the cap with the API-key callout and no error toast", async () => {
    intersecting.value = true;
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({ data: pageOf(96, 4), total: 2210, demoLimited: true }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await renderBrowser({ initial: pageOf(0, 24), total: 2210, demoMode: true });
    await waitFor(() => {
      expect(screen.getByTestId("demo-limit-callout")).toBeTruthy();
    });
    expect(screen.getByText(/capped at 100 results/)).toBeTruthy();
    const link = screen.getByRole("link", { name: /get an api key at exerciseapi\.dev/i });
    expect(link.getAttribute("href")).toBe("https://exerciseapi.dev/dashboard");
    expect(screen.queryByText("End of catalog.")).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
    // One fetch, then stops: no loop hammering the capped endpoint.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("infers the cap from offset + total if the flag is missing", async () => {
    intersecting.value = true;
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ data: pageOf(76, 24), total: 2210 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    ) as unknown as typeof fetch;
    // 76 already loaded (e.g. via favorites) + 24 = 100.
    await renderBrowser({ initial: pageOf(0, 76), total: 2210, demoMode: true });
    await waitFor(() => {
      expect(screen.getByTestId("demo-limit-callout")).toBeTruthy();
    });
  });

  it("a short result set ends with 'End of results.', no callout", async () => {
    await renderBrowser({ initial: pageOf(0, 5), total: 5, demoMode: true });
    expect(screen.getByText("End of results.")).toBeTruthy();
    expect(screen.queryByTestId("demo-limit-callout")).toBeNull();
  });

  it("updates total and filters when server props change on navigation", async () => {
    const { ExerciseBrowser } = await import("./exercise-browser");
    const { rerender } = render(
      <ExerciseBrowser
        muscles={[]}
        equipment={[]}
        categories={[]}
        initialExercises={pageOf(0, 24)}
        initialTotal={2210}
        initialFilters={NO_FILTERS}
        fetchPath="/api/list-exercises"
        demoMode={true}
      />
    );
    expect(screen.getByText("2,210 total")).toBeTruthy();

    rerender(
      <ExerciseBrowser
        muscles={[]}
        equipment={[]}
        categories={[]}
        initialExercises={[row("Barbell_Back_Squat", true)]}
        initialTotal={15}
        initialFilters={{ ...NO_FILTERS, videos: true }}
        fetchPath="/api/list-exercises"
        demoMode={true}
      />
    );
    expect(screen.getByText(/15 total/)).toBeTruthy();
    expect(screen.getByText(/The live demo includes 15 sample videos\./)).toBeTruthy();
    expect(screen.queryByText(/2,210/)).toBeNull();
  });
});

describe("ExerciseBrowser — starter (demo mode off)", () => {
  it("keeps 'Video coming soon', 'End of catalog.', and no demo copy", async () => {
    await renderBrowser({ initial: [row("A")], total: 1, filters: { videos: true } });
    expect(screen.getByText("Video coming soon")).toBeTruthy();
    expect(screen.getByText("End of catalog.")).toBeTruthy();
    expect(screen.queryByText(/sample videos/)).toBeNull();
    expect(screen.queryByText("Demo preview")).toBeNull();
  });

  it("ignores a stray demoLimited flag and keeps paging", async () => {
    intersecting.value = true;
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = new URL(typeof input === "string" ? input : input.toString(), "http://localhost");
      const offset = Number(url.searchParams.get("offset") ?? 0);
      return new Response(JSON.stringify({ data: pageOf(offset, 24), total: 2210, demoLimited: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const { unmount } = await renderBrowser({ initial: pageOf(0, 24), total: 2210 });
    // Paging continues past the first response.
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(screen.queryByTestId("demo-limit-callout")).toBeNull();
    unmount();
  });
});
