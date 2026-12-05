import { privatePageMetadata } from "@/lib/private-page-metadata";

export const metadata = privatePageMetadata;

export default function WorkoutsLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
