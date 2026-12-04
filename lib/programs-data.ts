/** Server-side loader for data/company-programs.json. Import only from server code (aggregate, mock, tests). */
import data from "../data/company-programs.json";
import type { Program } from "./programs";

export function loadPrograms(): Program[] {
  return (data as unknown as { programs: Program[] }).programs;
}

export const PROGRAMS_CHECKED_AT: string = (data as { checkedAt: string }).checkedAt;
