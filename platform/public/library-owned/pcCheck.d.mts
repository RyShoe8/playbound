import type { checkDisplay } from "../../src/lib/hardware/display";

type Lines = { min?: string | null; recommended?: string | null };
export type PcListing = {
  levels: { label: string; value: string; inherited: boolean }[];
  baseTitle?: string;
  sources?: string;
  target?: string;
};
export function systemSections(text: string): { os: string; text: string }[];
export function apiNames(text: string): string;
export function pcListing(lines?: Lines | null, base?: Lines | null, facts?: string[][], baseTitle?: string): PcListing;
export function pcCheckHtml(listing: PcListing, display?: ReturnType<typeof checkDisplay>): string;
