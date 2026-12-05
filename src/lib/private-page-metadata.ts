import type { Metadata } from "next";

// Per-user pages (the training log, the workout builder, sign-in) render
// only loading placeholders to a crawler, so they should not appear in
// search results. `follow: true` keeps their links (to the exercise
// library and exerciseapi.dev) crawlable.
export const privatePageMetadata: Metadata = {
  robots: { index: false, follow: true },
};
