import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Prompter",
  description:
    "Turn a vague idea into an Agent-ready task through choice-first AI clarification.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
