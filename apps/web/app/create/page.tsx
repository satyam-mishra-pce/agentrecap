import type { Metadata } from "next";
import { Create } from "@/components/create/Create";

export const metadata: Metadata = {
  title: "Your 2026, AgentRecap",
  robots: { index: false, follow: false },
};

export default function CreatePage() {
  return <Create />;
}
