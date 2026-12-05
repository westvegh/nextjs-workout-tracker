import { privatePageMetadata } from "@/lib/private-page-metadata";

export const metadata = privatePageMetadata;

export default function AuthLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
