import type { Metadata } from "next";
import Companies from "@/components/Companies";

export const metadata: Metadata = {
  title: "Company hackathons",
  description:
    "Hackathons run by companies and the government on their own sites: Google, Microsoft, JPMorgan, Flipkart, Infosys, TCS and more. Which are open now, which open next, and which lead to interviews or PPIs.",
};

export default function CompaniesPage() {
  return <Companies />;
}
