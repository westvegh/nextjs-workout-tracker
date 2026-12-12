import { afterEach, describe, expect, it } from "vitest";
import type { ApiExercise } from "@/lib/exercise-api/types";
import { EXAMPLE_WORKOUTS } from "@/data/example-workouts";
import {
  DEMO_FEATURED_IDS,
  DEMO_FULL_EXERCISE_IDS,
  DEMO_MAX_LIST_LIMIT,
  DEMO_MAX_PAGINATION_DEPTH,
  DEMO_SAMPLE_VIDEO_IDS,
  EXPLORER_SAMPLE_IDS,
  demoListWindow,
  filterDemoSampleExercises,
  isDemoFullDetailAllowed,
  isDemoVideoAllowed,
  isHostedDemoMode,
  sanitizeExerciseForDetail,
  sanitizeExerciseForList,
} from "./demo-gate";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

const SECRET = "SECRET-LONG-FORM-TEXT";
const CDN = "https://cdn.exerciseapi.dev/videos";

function fullExercise(overrides: Partial<ApiExercise> = {}): ApiExercise {
  const id = overrides.id ?? "Machine_Bench_Press";
  return {
    id,
    name: "Machine Bench Press",
    keywords: [`${SECRET} keyword`],
    primaryMuscles: ["chest"],
    secondaryMuscles: ["triceps", "shoulders"],
    equipment: "machine",
    force: "push",
    level: "beginner",
    mechanic: "compound",
    category: "strength",
    instructions: [`${SECRET} step 1`, `${SECRET} step 2`],
    exerciseTips: [`${SECRET} tip`],
    commonMistakes: [`${SECRET} mistake`],
    safetyInfo: `${SECRET} safety`,
    overview: `${SECRET} overview`,
    variations: [`${SECRET} variation`],
    images: [`https://cdn.exerciseapi.dev/images/${id}.jpg`],
    videos: [
      {
        url: `${CDN}/${id}.mp4`,
        format: "mp4",
        resolution: "1080p",
        aspectRatio: "16:9",
        durationSeconds: 8,
      },
    ],
    ...overrides,
  };
}

describe("isHostedDemoMode", () => {
  it("is true only for the exact string '1'", () => {
    process.env.HOSTED_DEMO_MODE = "1";
    expect(isHostedDemoMode()).toBe(true);
    for (const v of ["", "0", "true", "yes", " 1", "1 ", "01"]) {
      process.env.HOSTED_DEMO_MODE = v;
      expect(isHostedDemoMode()).toBe(false);
    }
    delete process.env.HOSTED_DEMO_MODE;
    expect(isHostedDemoMode()).toBe(false);
  });
});

describe("allowlists", () => {
  it("has exactly the 15 sample video IDs, unique", () => {
    expect(DEMO_SAMPLE_VIDEO_IDS).toHaveLength(15);
    expect(new Set(DEMO_SAMPLE_VIDEO_IDS).size).toBe(15);
    expect(DEMO_SAMPLE_VIDEO_IDS).toContain("Barbell_Back_Squat");
    expect(DEMO_SAMPLE_VIDEO_IDS).toContain("Roll-Up");
  });

  it("features the 8 flagship sample IDs in order", () => {
    expect(DEMO_FEATURED_IDS).toEqual([
      "Barbell_Back_Squat",
      "Bench_Press_-_Powerlifting",
      "Barbell_Deadlift",
      "Pushups",
      "Plank",
      "Romanian_Deadlift",
      "Pull-Up",
      "Downward_Facing_Dog",
    ]);
  });

  it("copies the 100 explorer IDs, unique", () => {
    expect(EXPLORER_SAMPLE_IDS).toHaveLength(100);
    expect(new Set(EXPLORER_SAMPLE_IDS).size).toBe(100);
  });

  it("full-detail set is the union of samples, example workouts, and explorer IDs", () => {
    const exampleIds = EXAMPLE_WORKOUTS.flatMap((w) =>
      w.exercises.map((e) => e.exercise_id)
    );
    expect(exampleIds).toHaveLength(12);
    const expected = new Set<string>([
      ...DEMO_SAMPLE_VIDEO_IDS,
      ...exampleIds,
      ...EXPLORER_SAMPLE_IDS,
    ]);
    expect([...DEMO_FULL_EXERCISE_IDS].sort()).toEqual([...expected].sort());
    // Overlaps (Plank, Pull-Up, Romanian_Deadlift, ...) keep it near 120.
    expect(DEMO_FULL_EXERCISE_IDS.size).toBeGreaterThan(100);
    expect(DEMO_FULL_EXERCISE_IDS.size).toBeLessThanOrEqual(127);
  });

  it("every sample video ID also gets full detail", () => {
    for (const id of DEMO_SAMPLE_VIDEO_IDS) {
      expect(isDemoFullDetailAllowed(id)).toBe(true);
    }
  });
});

describe("isDemoVideoAllowed (adversarial)", () => {
  it("allows the sample IDs", () => {
    for (const id of DEMO_SAMPLE_VIDEO_IDS) expect(isDemoVideoAllowed(id)).toBe(true);
  });

  it("rejects case, whitespace, encoding, and prototype-key tricks", () => {
    const tricks = [
      "barbell_back_squat",
      "BARBELL_BACK_SQUAT",
      " Barbell_Back_Squat",
      "Barbell_Back_Squat ",
      "Barbell_Back_Squat\n",
      "Barbell%5FBack%5FSquat",
      "Barbell_Back_Squat/../Machine_Bench_Press",
      "Barbell_Back_Squat,Machine_Bench_Press",
      "",
      "constructor",
      "__proto__",
      "toString",
      "hasOwnProperty",
      "Machine_Bench_Press",
      // In the full-detail set but not a sample video:
      "Dumbbell_Shoulder_Press",
      "Barbell_Squat",
    ];
    for (const id of tricks) expect(isDemoVideoAllowed(id)).toBe(false);
  });

  it("rejects non-string input without throwing", () => {
    expect(isDemoVideoAllowed(undefined as unknown as string)).toBe(false);
    expect(isDemoVideoAllowed(null as unknown as string)).toBe(false);
    expect(isDemoVideoAllowed(42 as unknown as string)).toBe(false);
    expect(isDemoFullDetailAllowed(undefined as unknown as string)).toBe(false);
  });

  it("full-detail check is also exact-match", () => {
    expect(isDemoFullDetailAllowed("plank")).toBe(false);
    expect(isDemoFullDetailAllowed("__proto__")).toBe(false);
    expect(isDemoFullDetailAllowed("Plank")).toBe(true);
  });
});

describe("sanitizeExerciseForList", () => {
  it("strips every long-form field and the gated video", () => {
    const out = sanitizeExerciseForList(fullExercise());
    expect(out).toEqual({
      id: "Machine_Bench_Press",
      name: "Machine Bench Press",
      primaryMuscles: ["chest"],
      equipment: "machine",
      force: "push",
      level: "beginner",
      mechanic: "compound",
      category: "strength",
      videos: [],
      keywords: [],
      secondaryMuscles: [],
      instructions: [],
      exerciseTips: [],
      commonMistakes: [],
      safetyInfo: "",
      overview: "",
      variations: [],
      images: [],
    });
    const json = JSON.stringify(out);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain("cdn.exerciseapi.dev");
  });

  it("keeps the video for a sample ID, still strips text", () => {
    const out = sanitizeExerciseForList(fullExercise({ id: "Barbell_Back_Squat" }));
    expect(out.videos).toHaveLength(1);
    expect(out.videos[0].url).toBe(`${CDN}/Barbell_Back_Squat.mp4`);
    expect(JSON.stringify(out)).not.toContain(SECRET);
    expect(out.images).toEqual([]);
  });

  it("drops unknown fields upstream may add later", () => {
    const ex = {
      ...fullExercise(),
      transcript: `${SECRET} transcript`,
      videoUrlHd: `${CDN}/hd.mp4`,
    } as unknown as ApiExercise;
    const out = sanitizeExerciseForList(ex) as unknown as Record<string, unknown>;
    expect(out.transcript).toBeUndefined();
    expect(out.videoUrlHd).toBeUndefined();
  });

  it("does not mutate the input", () => {
    const ex = fullExercise();
    const snapshot = JSON.stringify(ex);
    sanitizeExerciseForList(ex);
    expect(JSON.stringify(ex)).toBe(snapshot);
  });

  it("tolerates missing arrays", () => {
    const ex = {
      ...fullExercise(),
      primaryMuscles: undefined,
      videos: undefined,
    } as unknown as ApiExercise;
    const out = sanitizeExerciseForList(ex);
    expect(out.primaryMuscles).toEqual([]);
    expect(out.videos).toEqual([]);
  });
});

describe("sanitizeExerciseForDetail", () => {
  it("non-allowlisted ID: metadata only, no text, no video, flagged", () => {
    const { exercise, isPreviewOnly, videoGated } = sanitizeExerciseForDetail(
      fullExercise()
    );
    expect(isPreviewOnly).toBe(true);
    expect(videoGated).toBe(true);
    expect(exercise.name).toBe("Machine Bench Press");
    expect(exercise.primaryMuscles).toEqual(["chest"]);
    expect(exercise.category).toBe("strength");
    expect(exercise.equipment).toBe("machine");
    const json = JSON.stringify(exercise);
    expect(json).not.toContain(SECRET);
    expect(json).not.toContain("cdn.exerciseapi.dev");
  });

  it("non-allowlisted ID without a video: videoGated is false", () => {
    const { isPreviewOnly, videoGated } = sanitizeExerciseForDetail(
      fullExercise({ videos: [] })
    );
    expect(isPreviewOnly).toBe(true);
    expect(videoGated).toBe(false);
  });

  it("sample ID: full text and video", () => {
    const { exercise, isPreviewOnly, videoGated } = sanitizeExerciseForDetail(
      fullExercise({ id: "Barbell_Back_Squat" })
    );
    expect(isPreviewOnly).toBe(false);
    expect(videoGated).toBe(false);
    expect(exercise.instructions).toHaveLength(2);
    expect(exercise.videos[0].url).toBe(`${CDN}/Barbell_Back_Squat.mp4`);
  });

  it("full-detail but non-sample ID: full text, video and images hidden, unknown fields dropped", () => {
    const raw = {
      ...fullExercise({ id: "Dumbbell_Shoulder_Press" }),
      hlsUrl: `${CDN}/hls/Dumbbell_Shoulder_Press.m3u8`,
    } as unknown as ApiExercise;
    const { exercise, isPreviewOnly, videoGated } = sanitizeExerciseForDetail(raw);
    expect(isPreviewOnly).toBe(false);
    expect(videoGated).toBe(true);
    expect(exercise.instructions).toHaveLength(2);
    expect(exercise.videos).toEqual([]);
    expect(exercise.images).toEqual([]);
    expect((exercise as unknown as Record<string, unknown>).hlsUrl).toBeUndefined();
    expect(JSON.stringify(exercise)).not.toContain("cdn.exerciseapi.dev");
  });

  it("near-miss of an allowlisted ID gets the preview", () => {
    const { isPreviewOnly, exercise } = sanitizeExerciseForDetail(
      fullExercise({ id: "barbell_back_squat" })
    );
    expect(isPreviewOnly).toBe(true);
    expect(exercise.videos).toEqual([]);
    expect(JSON.stringify(exercise)).not.toContain(SECRET);
  });

  it("filterDemoSampleExercises matches multi-word and hyphen-variant queries", () => {
    const samples: ApiExercise[] = [
      fullExercise({
        id: "Barbell_Back_Squat",
        name: "Barbell Back Squat",
        primaryMuscles: ["quadriceps"],
        equipment: "barbell",
        category: "strength",
      }),
      fullExercise({
        id: "Pull-Up",
        name: "Pull-Up",
        primaryMuscles: ["lats"],
        equipment: "body only",
        category: "calisthenics",
      }),
    ];
    expect(
      filterDemoSampleExercises(samples, { search: "barbell squat" }).map((r) => r.id)
    ).toEqual(["Barbell_Back_Squat"]);
    expect(
      filterDemoSampleExercises(samples, { search: "pull up" }).map((r) => r.id)
    ).toEqual(["Pull-Up"]);
  });
});

describe("filterDemoSampleExercises", () => {
  const rows: ApiExercise[] = [
    fullExercise({
      id: "Barbell_Back_Squat",
      name: "Barbell Back Squat",
      primaryMuscles: ["quadriceps"],
      equipment: "barbell",
      category: "strength",
      keywords: ["legs"],
    }),
    fullExercise({
      id: "Pushups",
      name: "Pushups",
      primaryMuscles: ["chest"],
      equipment: "body only",
      category: "calisthenics",
      keywords: ["press-up"],
    }),
    fullExercise({
      id: "Downward_Facing_Dog",
      name: "Downward Facing Dog",
      primaryMuscles: ["hamstrings"],
      equipment: null,
      category: "yoga",
      keywords: [],
    }),
  ];
  const groups = {
    chest: ["chest", "pectorals"],
    "upper legs": ["quadriceps", "hamstrings"],
  };

  it("no filters returns everything in order", () => {
    expect(filterDemoSampleExercises(rows, {}).map((r) => r.id)).toEqual([
      "Barbell_Back_Squat",
      "Pushups",
      "Downward_Facing_Dog",
    ]);
  });

  it("search is case-insensitive across name, id, category, equipment, muscles, keywords", () => {
    const ids = (search: string) =>
      filterDemoSampleExercises(rows, { search }).map((r) => r.id);
    expect(ids("SQUAT")).toEqual(["Barbell_Back_Squat"]);
    expect(ids("downward_facing")).toEqual(["Downward_Facing_Dog"]);
    expect(ids("yoga")).toEqual(["Downward_Facing_Dog"]);
    expect(ids("body only")).toEqual(["Pushups"]);
    expect(ids("quadriceps")).toEqual(["Barbell_Back_Squat"]);
    expect(ids("press-up")).toEqual(["Pushups"]);
    expect(ids("  squat  ")).toEqual(["Barbell_Back_Squat"]);
    expect(ids("zzz-nothing")).toEqual([]);
  });

  it("muscle display groups expand via the map", () => {
    const ids = filterDemoSampleExercises(rows, { muscles: ["Upper Legs"] }, groups).map(
      (r) => r.id
    );
    expect(ids).toEqual(["Barbell_Back_Squat", "Downward_Facing_Dog"]);
  });

  it("muscle filter falls back to raw muscle names without a map", () => {
    expect(
      filterDemoSampleExercises(rows, { muscles: ["Chest"] }).map((r) => r.id)
    ).toEqual(["Pushups"]);
  });

  it("muscle filter does not treat prototype keys as groups", () => {
    expect(
      filterDemoSampleExercises(rows, { muscles: ["constructor"] }, groups)
    ).toEqual([]);
  });

  it("OR within an axis, AND across axes", () => {
    expect(
      filterDemoSampleExercises(rows, {
        equipment: ["Barbell", "body only"],
      }).map((r) => r.id)
    ).toEqual(["Barbell_Back_Squat", "Pushups"]);
    expect(
      filterDemoSampleExercises(rows, {
        equipment: ["barbell", "body only"],
        categories: ["calisthenics"],
      }).map((r) => r.id)
    ).toEqual(["Pushups"]);
  });

  it("ignores blank filter values", () => {
    expect(
      filterDemoSampleExercises(rows, {
        muscles: ["", "  "],
        equipment: [""],
        categories: [],
        search: "   ",
      })
    ).toHaveLength(3);
  });
});

describe("demoListWindow", () => {
  it("clamps limit to 24", () => {
    expect(demoListWindow(0, 200)).toEqual({ offset: 0, limit: DEMO_MAX_LIST_LIMIT });
  });

  it("never lets offset + limit exceed the cap", () => {
    expect(demoListWindow(96, 24)).toEqual({ offset: 96, limit: 4 });
    expect(demoListWindow(99, 24)).toEqual({ offset: 99, limit: 1 });
    for (let offset = 0; offset < DEMO_MAX_PAGINATION_DEPTH; offset += 7) {
      const w = demoListWindow(offset, 1000)!;
      expect(w.offset + w.limit).toBeLessThanOrEqual(DEMO_MAX_PAGINATION_DEPTH);
      expect(w.limit).toBeGreaterThanOrEqual(1);
    }
  });

  it("returns null at or past the cap", () => {
    expect(demoListWindow(100, 24)).toBeNull();
    expect(demoListWindow(500, 100)).toBeNull();
    expect(demoListWindow(1e12, 1)).toBeNull();
    expect(demoListWindow(Infinity, 1)).toBeNull();
    expect(demoListWindow(-Infinity, 24)).toEqual({ offset: 0, limit: 24 });
  });

  it("floors fractional and sanitizes junk input", () => {
    expect(demoListWindow(99.9, 24)).toEqual({ offset: 99, limit: 1 });
    expect(demoListWindow(0, 2.7)).toEqual({ offset: 0, limit: 2 });
    expect(demoListWindow(-50, 24)).toEqual({ offset: 0, limit: 24 });
    expect(demoListWindow(NaN, NaN)).toEqual({ offset: 0, limit: 24 });
    expect(demoListWindow(0, 0)).toEqual({ offset: 0, limit: 1 });
    expect(demoListWindow(0, -5)).toEqual({ offset: 0, limit: 1 });
  });
});
