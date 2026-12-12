import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ApiExercise } from "@/lib/exercise-api/types";
import { DEMO_SAMPLE_VIDEO_IDS } from "@/lib/demo-gate";
import {
  CDN_VIDEO_HOST,
  SECRET,
  allStrings,
  installFakeUpstream,
} from "@/test-utils/fake-upstream";

// Server pages under test call unstable_cache and Supabase. Outside a Next.js
// request both need stand-ins: the cache becomes a passthrough (so the real
// sample loader runs against the fake upstream) and the visitor is signed out.
vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: null } }) },
  }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

const ORIGINAL_ENV = { ...process.env };
const ORIGINAL_FETCH = globalThis.fetch;
const SAMPLE_SET = new Set<string>(DEMO_SAMPLE_VIDEO_IDS);

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, EXERCISEAPI_KEY: "test-key" };
  delete process.env.HOSTED_DEMO_MODE;
});

afterEach(() => {
  globalThis.fetch = ORIGINAL_FETCH;
  process.env = { ...ORIGINAL_ENV };
});

async function detailHtml(id: string): Promise<string> {
  const { default: ExerciseDetailPage } = await import("./exercises/[id]/page");
  const el = await ExerciseDetailPage({ params: Promise.resolve({ id }) });
  return renderToStaticMarkup(el);
}

/** Depth-first search of an unrendered element tree for a component type. */
function findElements(node: ReactNode, type: unknown, out: ReactElement[] = []) {
  if (Array.isArray(node)) {
    node.forEach((n) => findElements(n, type, out));
  } else if (isValidElement(node)) {
    if (node.type === type) out.push(node);
    const props = node.props as { children?: ReactNode };
    findElements(props.children, type, out);
  }
  return out;
}

function videoUrlsIn(text: string): string[] {
  return text.match(/https:\/\/cdn\.exerciseapi\.dev\/videos\/[^"'\s)]+\.mp4/g) ?? [];
}

describe("/exercises/[id] — hosted demo mode ON", () => {
  beforeEach(() => {
    process.env.HOSTED_DEMO_MODE = "1";
  });

  it("non-allowlisted ID: name + metadata + CTA, zero long-form text or video", async () => {
    installFakeUpstream();
    const html = await detailHtml("Machine_Bench_Press");
    expect(html).toContain("Machine Bench Press");
    expect(html).toContain("Sign in to add");
    expect(html).toContain("barbell"); // metadata table
    expect(html).toContain('data-testid="demo-video-preview"');
    expect(html).toContain('data-testid="demo-detail-preview"');
    expect(html).toContain('href="/exercises?videos=1"');
    expect(html).toContain('href="https://exerciseapi.dev/dashboard"');
    // Only one CTA link pair on a preview-only page (inside DemoDetailPreview, not duplicated in DemoVideoPreview).
    expect(html.match(/Browse sample videos/g)?.length).toBe(1);
    expect(html).toContain("Live demo includes 15 sample videos.");
    expect(html).not.toContain("sample demo videos");
    expect(html).not.toContain(SECRET);
    expect(html).not.toContain(CDN_VIDEO_HOST);
    expect(html).not.toContain("<video");
    expect(html).not.toContain("Video coming soon");
    expect(html).not.toMatch(/Instructions|Common mistakes|>Safety<|Variations/);
  });

  it("sample ID: full instructions and a working video", async () => {
    installFakeUpstream();
    const html = await detailHtml("Barbell_Back_Squat");
    expect(html).toContain(`${SECRET} step one for Barbell_Back_Squat`);
    expect(html).toContain(`${SECRET} tip for Barbell_Back_Squat`);
    expect(videoUrlsIn(html)).toEqual([
      "https://cdn.exerciseapi.dev/videos/Barbell_Back_Squat.mp4",
    ]);
    expect(html).not.toContain("demo-video-preview");
    expect(html).not.toContain("demo-detail-preview");
  });

  it("full-detail but non-sample ID: text shown, video replaced by preview card", async () => {
    installFakeUpstream([
      ...(await import("@/test-utils/fake-upstream")).fakeCatalog(30),
      (await import("@/test-utils/fake-upstream")).fakeExercise("Dumbbell_Shoulder_Press"),
    ]);
    const html = await detailHtml("Dumbbell_Shoulder_Press");
    expect(html).toContain(`${SECRET} step one for Dumbbell_Shoulder_Press`);
    expect(html).not.toContain(CDN_VIDEO_HOST);
    expect(html).toContain('data-testid="demo-video-preview"');
    expect(html).not.toContain("demo-detail-preview");
  });

  it("unknown ID still shows 'Exercise not found'", async () => {
    installFakeUpstream();
    const html = await detailHtml("Does_Not_Exist");
    expect(html).toContain("Exercise not found");
  });

  it("near-miss of a sample ID does not unlock it", async () => {
    const fixtures = await import("@/test-utils/fake-upstream");
    installFakeUpstream([fixtures.fakeExercise("barbell_back_squat")]);
    const html = await detailHtml("barbell_back_squat");
    expect(html).not.toContain(SECRET);
    expect(html).not.toContain(CDN_VIDEO_HOST);
  });
});

describe("/exercises/[id] — hosted demo mode OFF", () => {
  it("renders full text and video for any exercise", async () => {
    installFakeUpstream();
    const html = await detailHtml("Machine_Bench_Press");
    expect(html).toContain(`${SECRET} step one for Machine_Bench_Press`);
    expect(videoUrlsIn(html)).toEqual([
      "https://cdn.exerciseapi.dev/videos/Machine_Bench_Press.mp4",
    ]);
    expect(html).not.toContain("demo-video-preview");
    expect(html).not.toContain("demo-detail-preview");
  });
});

async function exercisesBrowserProps(search: Record<string, string | string[]>) {
  const { default: ExercisesPage } = await import("./exercises/page");
  const { ExerciseBrowser } = await import("@/components/exercise-browser");
  const tree = await ExercisesPage({ searchParams: Promise.resolve(search) });
  const [browser] = findElements(tree, ExerciseBrowser);
  expect(browser).toBeTruthy();
  return browser.props as {
    initialExercises: ApiExercise[];
    initialTotal: number | null;
    demoMode?: boolean;
  };
}

describe("/exercises — client props (RSC payload)", () => {
  it("demo ON, unfiltered: sanitized rows, sample-only videos", async () => {
    process.env.HOSTED_DEMO_MODE = "1";
    installFakeUpstream();
    const props = await exercisesBrowserProps({});
    expect(props.demoMode).toBe(true);
    expect(props.initialExercises).toHaveLength(24);
    const strings = allStrings(props);
    expect(strings.filter((s) => s.includes(SECRET))).toEqual([]);
    for (const url of strings.filter((s) => s.includes(CDN_VIDEO_HOST))) {
      expect(SAMPLE_SET.has(url.split("/").pop()!.replace(".mp4", ""))).toBe(true);
    }
    const machine = props.initialExercises.find((e) => e.id === "Machine_Bench_Press")!;
    expect(machine.videos).toEqual([]);
  });

  it("demo ON, videos=1: exactly the 15 samples, every one with a video", async () => {
    process.env.HOSTED_DEMO_MODE = "1";
    installFakeUpstream();
    const props = await exercisesBrowserProps({ videos: "1" });
    expect(props.initialTotal).toBe(15);
    expect(props.initialExercises.map((e) => e.id)).toEqual([...DEMO_SAMPLE_VIDEO_IDS]);
    expect(props.initialExercises.every((e) => e.videos.length === 1)).toBe(true);
    expect(allStrings(props).filter((s) => s.includes(SECRET))).toEqual([]);
  });

  it("demo ON, videos=1 + muscle display group filters in memory", async () => {
    process.env.HOSTED_DEMO_MODE = "1";
    installFakeUpstream();
    const props = await exercisesBrowserProps({ videos: "1", muscle: "Core" });
    expect(props.initialExercises.length).toBeGreaterThan(0);
    expect(props.initialExercises.every((e) => e.primaryMuscles.includes("abdominals"))).toBe(
      true
    );
    expect(props.initialTotal).toBe(props.initialExercises.length);
  });

  it("demo OFF: full rows pass through, demoMode false", async () => {
    installFakeUpstream();
    const props = await exercisesBrowserProps({});
    expect(props.demoMode).toBe(false);
    const machine = props.initialExercises.find((e) => e.id === "Machine_Bench_Press")!;
    expect(machine.instructions.length).toBeGreaterThan(0);
    expect(machine.videos).toHaveLength(1);
  });
});

describe("/ — homepage", () => {
  async function homeTree() {
    const { default: Home } = await import("./page");
    return Home();
  }

  it("demo ON: features the 8 flagship sample exercises, all with video", async () => {
    process.env.HOSTED_DEMO_MODE = "1";
    installFakeUpstream();
    const { FeaturedMovementCard } = await import("@/components/featured-movement-card");
    const cards = findElements(await homeTree(), FeaturedMovementCard);
    expect(cards.map((c) => (c.props as { id: string }).id)).toEqual([
      "Barbell_Back_Squat",
      "Bench_Press_-_Powerlifting",
      "Barbell_Deadlift",
      "Pushups",
      "Plank",
      "Romanian_Deadlift",
      "Pull-Up",
      "Downward_Facing_Dog",
    ]);
    for (const c of cards) {
      const { id, videoUrl } = c.props as { id: string; videoUrl: string };
      expect(videoUrl).toBe(`https://cdn.exerciseapi.dev/videos/${id}.mp4`);
    }
  });

  it("demo ON: the featured section links to sample videos", async () => {
    process.env.HOSTED_DEMO_MODE = "1";
    installFakeUpstream();
    expect(allStrings(await homeTree())).toContain("Browse sample videos");
  });

  it("copy no longer claims every exercise has a video (both modes)", async () => {
    for (const mode of ["1", undefined]) {
      if (mode) process.env.HOSTED_DEMO_MODE = mode;
      else delete process.env.HOSTED_DEMO_MODE;
      installFakeUpstream();
      const strings = allStrings(await homeTree());
      expect(strings.join(" ")).not.toMatch(/Every exercise ships with demo video/);
      expect(strings).toContain(
        "Includes demo videos, step-by-step instructions, tips, common mistakes, and safety info."
      );
    }
  });

  it("demo OFF: featured cards still come from upstream hasVideo=true", async () => {
    const { calls } = installFakeUpstream();
    const { FeaturedMovementCard } = await import("@/components/featured-movement-card");
    const cards = findElements(await homeTree(), FeaturedMovementCard);
    expect(cards.length).toBe(8);
    const listCall = calls.find((c) => c.url.pathname.endsWith("/exercises"))!;
    expect(listCall.url.searchParams.get("hasVideo")).toBe("true");
    expect(allStrings(await homeTree())).toContain("Browse all videos");
  });
});

describe("/workouts/new — prefill video", () => {
  async function prefillFor(exerciseId: string) {
    const { default: NewWorkoutPage } = await import("./workouts/new/page");
    const el = (await NewWorkoutPage({
      searchParams: Promise.resolve({ exerciseId }),
    })) as ReactElement<{ prefill: { videoUrl: string | null } | null }>;
    return el.props.prefill;
  }

  it("demo ON: non-sample prefill carries no video URL", async () => {
    process.env.HOSTED_DEMO_MODE = "1";
    installFakeUpstream();
    expect((await prefillFor("Machine_Bench_Press"))?.videoUrl).toBeNull();
  });

  it("demo ON: sample prefill keeps its video URL", async () => {
    process.env.HOSTED_DEMO_MODE = "1";
    installFakeUpstream();
    expect((await prefillFor("Pushups"))?.videoUrl).toBe(
      "https://cdn.exerciseapi.dev/videos/Pushups.mp4"
    );
  });

  it("demo OFF: any prefill keeps its video URL", async () => {
    installFakeUpstream();
    expect((await prefillFor("Machine_Bench_Press"))?.videoUrl).toBe(
      "https://cdn.exerciseapi.dev/videos/Machine_Bench_Press.mp4"
    );
  });
});
