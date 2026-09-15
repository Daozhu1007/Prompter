import type { Metadata } from "next";
import { NextApp } from "@/next/NextApp";

export const metadata: Metadata = {
  title: "Prompter Next P0",
  description: "你告诉我想把什么事情办成。剩下的，我们先把下一步做对。",
};
export default function NextPage() {
  return <NextApp />;
}
