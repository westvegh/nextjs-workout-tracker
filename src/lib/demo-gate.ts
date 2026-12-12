import { EXAMPLE_WORKOUTS } from "@/data/example-workouts";
import type { ApiExercise } from "@/lib/exercise-api/types";

/**
 * Hosted demo gate — single source of truth.
 *
 * The public hosted demo (workouts.exerciseapi.dev) sets HOSTED_DEMO_MODE=1.
 * In that mode every public route and server-rendered page limits what it
 * hands to the browser:
 *   - Long-form text (instructions, tips, mistakes, safety, overview,
 *     variations, keywords, images) is stripped from list/search payloads.
 *   - Video URLs are only exposed for the 15 sample exercises below.
 *   - Full exercise detail is only rendered for a fixed allowlist.
 *   - List pagination stops at DEMO_MAX_PAGINATION_DEPTH results.
 *
 * When HOSTED_DEMO_MODE is unset (anyone who forks the starter with their own
 * key), none of this applies and the app behaves exactly as before.
 *
 * Everything in this module is pure so it can be unit-tested without a
 * Next.js request context. The cached upstream loader lives in
 * src/lib/demo-samples.ts.
 */

export const DEMO_MAX_PAGINATION_DEPTH = 100;
export const DEMO_MAX_LIST_LIMIT = 24;
export const DEMO_API_KEY_URL = "https://exerciseapi.dev/dashboard";
export const DEMO_SAMPLE_VIDEOS_PATH = "/exercises?videos=1";

export function isHostedDemoMode(): boolean {
  return process.env.HOSTED_DEMO_MODE === "1";
}

export const DEMO_SAMPLE_VIDEO_IDS = [
  "Barbell_Back_Squat",
  "Bench_Press_-_Powerlifting",
  "Barbell_Deadlift",
  "Pushups",
  "Plank",
  "Romanian_Deadlift",
  "Pull-Up",
  "Downward_Facing_Dog",
  "Cobra_Pose",
  "Glute_Bridge",
  "Bird_Dog",
  "Mountain_Climbers",
  "Jumping_Jacks",
  "Dynamic_Leg_Swings_Front_to_Back",
  "Roll-Up",
] as const;

export const DEMO_SAMPLE_VIDEO_COUNT = DEMO_SAMPLE_VIDEO_IDS.length;

/** Homepage "See it in action" cards in demo mode, in display order. */
export const DEMO_FEATURED_IDS: readonly string[] = DEMO_SAMPLE_VIDEO_IDS.slice(
  0,
  8
);

/**
 * The exerciseapi.dev explorer's full-text allowlist (100 IDs), copied
 * verbatim from the exercise-api web app's explorer-demo-ids.ts.
 */
export const EXPLORER_SAMPLE_IDS = [
  "180_Degree_Jumps",
  "1_5_Rep_Squat",
  "360_Degree_Jumps",
  "3_4_Sit-Up",
  "90-90_Hip_Stretch",
  "90-90_Hip_Stretch_Transition",
  "90_90_Hamstring",
  "90_90_Hip_External_Rotation_RAILs",
  "90_90_Hip_Internal_Rotation_PAILs",
  "90_90_Hip_Stretch",
  "A-Skip",
  "A-Skips",
  "Ab_Crunch_Machine",
  "Ab_Roller",
  "Accommodating_Resistance_Deadlift",
  "Achilles_Tendon_Stretch",
  "Active_Range_Of_Motion_Ankle",
  "Active_Range_Of_Motion_Hip",
  "Active_Range_Of_Motion_Shoulder",
  "Active_Straight_Leg_Raise",
  "Adductor",
  "Adductor_Foam_Roll",
  "Adductor_Groin",
  "Advanced_Kettlebell_Windmill",
  "Advanced_Tucked_Front_Lever",
  "Advanced_Tucked_Planche",
  "Air_Bike",
  "All_Fours_Quad_Stretch",
  "Alphabet_Ankle_Exercises",
  "Alternate_Hammer_Curl",
  "Alternate_Heel_Touchers",
  "Alternate_Incline_Dumbbell_Curl",
  "Alternate_Leg_Diagonal_Bound",
  "Alternate_Nostril_Breathing",
  "Alternating_Cable_Shoulder_Press",
  "Alternating_Jump_Lunge",
  "Alternating_Jump_Lunges",
  "Alternating_Leg_Bound",
  "Alternating_Step_Up_Jump",
  "Ankle_Alphabet",
  "Ankle_Bounce",
  "Ankle_Circles",
  "Ankle_Controlled_Articular_Rotations",
  "Ankle_Dorsiflexion_CARs",
  "Ankle_Dorsiflexion_End-Range_Isometric",
  "Ankle_Dorsiflexion_PAILs_RAILs",
  "Ankle_On_The_Knee",
  "Anterior_Tibialis-SMR",
  "Archer_Pull-Up",
  "Archer_Push-Up",
  "Archer_Squat",
  "Arm_Circles",
  "Arm_Cross_Stretch",
  "Assault_Bike_Sprints",
  "Assault_Bike_Steady_State",
  "Assault_Bike_Tabata",
  "Assisted_Dip",
  "Assisted_Pistol_Squat",
  "B-Skip",
  "B-Skips",
  "Baby_Cobra",
  "Back_Lever",
  "Backward_Medicine_Ball_Throw",
  "Balance_Board_Single_Leg_Stand",
  "Balance_Board_Squats",
  "Balance_Board_Standing",
  "Barbell_T-Bar_Row",
  "Battle_Rope_Alternating_Waves",
  "Bharadvajasana",
  "Bird_of_Paradise",
  "Block-Assisted_Crow",
  "Boat_Pose",
  "Bound_Angle_Pose",
  "Bound_Extended_Side_Angle",
  "Bound_Side_Angle_With_Strap",
  "Burpees",
  "Cable_Bicep_Curl",
  "Cat_Cow_Stretch",
  "Crunches",
  "Dumbbell_Shoulder_Press",
  "Hip_Circles",
  "Kettlebell_Swings",
  "Leg_Press",
  "Leverage_Deadlift",
  "Lunge_Sprint",
  "Machine_Lat_Pulldown",
  "Machine_Triceps_Extension",
  "Muscle-Up",
  "Pause_Bench_Press",
  "Pin_Squat",
  "Plank",
  "Pull-Up",
  "Romanian_Deadlift",
  "Seated_Hamstring_Stretch",
  "Single-Leg_Hip_Thrust",
  "Single_Arm_Overhead_Press",
  "Standing_Calf_Stretch",
  "Sun_Salutation_A",
  "T_Push-Up",
  "Warrior_II",
] as const;

const EXAMPLE_WORKOUT_EXERCISE_IDS: readonly string[] = EXAMPLE_WORKOUTS.flatMap(
  (w) => w.exercises.map((e) => e.exercise_id)
);

const SAMPLE_VIDEO_ID_SET: ReadonlySet<string> = new Set(DEMO_SAMPLE_VIDEO_IDS);

export const DEMO_FULL_EXERCISE_IDS: ReadonlySet<string> = new Set<string>([
  ...DEMO_SAMPLE_VIDEO_IDS,
  ...EXAMPLE_WORKOUT_EXERCISE_IDS,
  ...EXPLORER_SAMPLE_IDS,
]);

/**
 * Exact, case-sensitive match only. Upstream IDs are case-sensitive, so a
 * near-miss like "barbell_back_squat" must not unlock a gated record.
 */
export function isDemoVideoAllowed(id: string): boolean {
  return typeof id === "string" && SAMPLE_VIDEO_ID_SET.has(id);
}

export function isDemoFullDetailAllowed(id: string): boolean {
  return typeof id === "string" && DEMO_FULL_EXERCISE_IDS.has(id);
}

/**
 * List/search shape for the hosted demo: identity + short metadata only.
 * Builds a fresh object from an explicit field list, so any field upstream
 * adds later is dropped by default rather than leaked.
 */
export function sanitizeExerciseForList(ex: ApiExercise): ApiExercise {
  return {
    id: ex.id,
    name: ex.name,
    primaryMuscles: Array.isArray(ex.primaryMuscles) ? [...ex.primaryMuscles] : [],
    equipment: ex.equipment ?? null,
    force: ex.force ?? null,
    level: ex.level,
    mechanic: ex.mechanic ?? null,
    category: ex.category,
    videos:
      isDemoVideoAllowed(ex.id) && Array.isArray(ex.videos)
        ? ex.videos.map((v) => ({ ...v }))
        : [],
    keywords: [],
    secondaryMuscles: [],
    instructions: [],
    exerciseTips: [],
    commonMistakes: [],
    safetyInfo: "",
    overview: "",
    variations: [],
    images: [],
  };
}

export interface SanitizedDetail {
  exercise: ApiExercise;
  /** True when the exercise is outside DEMO_FULL_EXERCISE_IDS. */
  isPreviewOnly: boolean;
  /** True when upstream had a video that the demo is hiding. */
  videoGated: boolean;
}

export function sanitizeExerciseForDetail(ex: ApiExercise): SanitizedDetail {
  const videoAllowed = isDemoVideoAllowed(ex.id);
  const upstreamVideos = Array.isArray(ex.videos) ? ex.videos : [];
  const videoGated = !videoAllowed && upstreamVideos.length > 0;
  const videos = videoAllowed ? upstreamVideos.map((v) => ({ ...v })) : [];

  if (isDemoFullDetailAllowed(ex.id)) {
    return {
      exercise: {
        id: ex.id,
        name: ex.name,
        keywords: Array.isArray(ex.keywords) ? [...ex.keywords] : [],
        primaryMuscles: Array.isArray(ex.primaryMuscles)
          ? [...ex.primaryMuscles]
          : [],
        secondaryMuscles: Array.isArray(ex.secondaryMuscles)
          ? [...ex.secondaryMuscles]
          : [],
        equipment: ex.equipment ?? null,
        force: ex.force ?? null,
        level: ex.level,
        mechanic: ex.mechanic ?? null,
        category: ex.category,
        instructions: Array.isArray(ex.instructions) ? [...ex.instructions] : [],
        exerciseTips: Array.isArray(ex.exerciseTips) ? [...ex.exerciseTips] : [],
        commonMistakes: Array.isArray(ex.commonMistakes)
          ? [...ex.commonMistakes]
          : [],
        safetyInfo: typeof ex.safetyInfo === "string" ? ex.safetyInfo : "",
        overview: typeof ex.overview === "string" ? ex.overview : "",
        variations: Array.isArray(ex.variations) ? [...ex.variations] : [],
        images: [],
        videos,
      },
      isPreviewOnly: false,
      videoGated,
    };
  }

  return {
    exercise: {
      id: ex.id,
      name: ex.name,
      primaryMuscles: Array.isArray(ex.primaryMuscles) ? ex.primaryMuscles : [],
      secondaryMuscles: Array.isArray(ex.secondaryMuscles)
        ? ex.secondaryMuscles
        : [],
      equipment: ex.equipment ?? null,
      force: ex.force ?? null,
      level: ex.level,
      mechanic: ex.mechanic ?? null,
      category: ex.category,
      keywords: [],
      instructions: [],
      exerciseTips: [],
      commonMistakes: [],
      safetyInfo: "",
      overview: "",
      variations: [],
      images: [],
      videos: [],
    },
    isPreviewOnly: true,
    videoGated,
  };
}

export interface DemoSampleFilters {
  search?: string;
  muscles?: string[];
  equipment?: string[];
  categories?: string[];
}

/** Lowercased display group → lowercased muscle names. */
export type MuscleGroupMap = Record<string, string[]>;

function lower(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase() : "";
}

function cleanList(values: string[] | undefined): string[] {
  return (values ?? []).map(lower).filter((v) => v.length > 0);
}

/**
 * In-memory filter for the 15 sample-video rows. Mirrors upstream semantics:
 * OR within an axis, AND across axes. Muscle filter values may be display
 * groups (e.g. "Chest"), which expand via muscleGroupMap; a value that is not
 * a known group is matched as a raw muscle name.
 */
function normalizeSearchText(v: unknown): string {
  return lower(v).replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

export function filterDemoSampleExercises(
  rows: readonly ApiExercise[],
  filters: DemoSampleFilters,
  muscleGroupMap: MuscleGroupMap = {}
): ApiExercise[] {
  const tokens = normalizeSearchText(filters.search)
    .split(" ")
    .filter((t) => t.length > 0);
  const muscleFilters = cleanList(filters.muscles);
  const equipmentFilters = new Set(cleanList(filters.equipment));
  const categoryFilters = new Set(cleanList(filters.categories));

  const muscleTargets = new Set<string>();
  for (const m of muscleFilters) {
    muscleTargets.add(m);
    const expanded = Object.prototype.hasOwnProperty.call(muscleGroupMap, m)
      ? muscleGroupMap[m]
      : undefined;
    if (Array.isArray(expanded)) {
      for (const inner of expanded) {
        const v = lower(inner);
        if (v) muscleTargets.add(v);
      }
    }
  }

  return rows.filter((ex) => {
    if (tokens.length > 0) {
      const combined = [
        ex.name,
        ex.id,
        ex.category,
        ex.equipment ?? "",
        ...(ex.primaryMuscles ?? []),
        ...(ex.keywords ?? []),
      ]
        .map(normalizeSearchText)
        .filter(Boolean)
        .join(" ");
      if (!tokens.every((token) => combined.includes(token))) return false;
    }
    if (muscleTargets.size > 0) {
      const primary = (ex.primaryMuscles ?? []).map(lower);
      if (!primary.some((m) => muscleTargets.has(m))) return false;
    }
    if (equipmentFilters.size > 0 && !equipmentFilters.has(lower(ex.equipment))) {
      return false;
    }
    if (categoryFilters.size > 0 && !categoryFilters.has(lower(ex.category))) {
      return false;
    }
    return true;
  });
}

/**
 * Pagination window for capped demo list reads. Returns null when the
 * requested offset is already at or past the cap.
 */
export function demoListWindow(
  rawOffset: number,
  rawLimit: number
): { offset: number; limit: number } | null {
  // NaN → 0; +Infinity stays Infinity and lands past the cap below.
  const offset = Number.isNaN(rawOffset) ? 0 : Math.max(0, Math.floor(rawOffset));
  const requested = Number.isFinite(rawLimit)
    ? Math.max(1, Math.floor(rawLimit))
    : DEMO_MAX_LIST_LIMIT;
  if (offset >= DEMO_MAX_PAGINATION_DEPTH) return null;
  const limit = Math.min(
    requested,
    DEMO_MAX_LIST_LIMIT,
    DEMO_MAX_PAGINATION_DEPTH - offset
  );
  return { offset, limit };
}
