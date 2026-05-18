import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Super Plumber Bros",
  description: "A Mario-style platformer built with Next.js + Canvas",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
