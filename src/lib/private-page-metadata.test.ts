import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { metadata as workoutsMetadata } from "@/app/workouts/layout";
import { metadata as authMetadata } from "@/app/auth/layout";

describe("private pages stay out of search results", () => {
  it.each([
    ["/workouts/*", workoutsMetadata],
    ["/auth/*", authMetadata],
  ])("%s is noindex, follow", (_route, metadata) => {
    expect(metadata.robots).toEqual({ index: false, follow: true });
  });

  it("the root layout does not noindex the public pages", () => {
    // The root layout loads next/font, which vitest cannot import; read it.
    const root = readFileSync(
      path.join(__dirname, "..", "app", "layout.tsx"),
      "utf8",
    );
    expect(root).not.toMatch(/index:\s*false/);
  });

  it("no page or nested layout under a private section overrides the rule", () => {
    const appDir = path.join(__dirname, "..", "app");
    for (const dir of ["workouts", "auth"]) {
      const files = readdirSync(path.join(appDir, dir), {
        recursive: true,
      }) as string[];
      const overrides = files
        .filter((f) => /(^|\/)(page|layout)\.tsx$/.test(f))
        .filter((f) => !(f === "layout.tsx"))
        .filter((f) =>
          /export\s+(const\s+metadata|(async\s+)?function\s+generateMetadata)|robots/.test(
            readFileSync(path.join(appDir, dir, f), "utf8"),
          ),
        );
      expect(overrides).toEqual([]);
    }
  });

  it("the private sections have a layout (so no page escapes the rule)", () => {
    for (const dir of ["workouts", "auth"]) {
      const files = readdirSync(path.join(__dirname, "..", "app", dir));
      expect(files).toContain("layout.tsx");
    }
  });
});
