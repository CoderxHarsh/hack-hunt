import type { Metadata } from "next";
import Companies from "@/components/Companies";
import { loadPageFeed } from "@/lib/page-feed";

export const metadata: Metadata = {
  title: "Company hackathons",
  description:
    "Hackathons run by companies and the government on their own sites: Google, Microsoft, JPMorgan, Flipkart, Infosys, TCS and more. Which are open now, which open next, and which lead to interviews or PPIs.",
  alternates: { canonical: "/companies" },
};

// Same rules as the home page: rebuilt in the background at most every 30 minutes.
export const revalidate = 1800;

export default async function CompaniesPage() {
  const feed = await loadPageFeed();
  // This page only needs the programs and their open events, not the whole list.
  const slim = feed && { ...feed, hackathons: feed.hackathons.filter((h) => h.company) };
  return <Companies initialFeed={slim} renderedAt={Date.now()} />;
}
