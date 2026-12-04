import type { Metadata } from "next";
import Tracker from "@/components/Tracker";

export const metadata: Metadata = {
  title: "My applications",
  description: "Track the hackathons you applied to, from saved to registered, team ready, submitted and the result.",
  // Each visitor's own board, stored in their browser: nothing for search engines here.
  robots: { index: false, follow: true },
  alternates: { canonical: "/tracker" },
};

export default function TrackerPage() {
  return <Tracker />;
}
