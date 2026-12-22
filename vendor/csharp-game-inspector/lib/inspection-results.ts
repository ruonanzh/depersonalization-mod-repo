import { truncate } from "./decompile.ts";

export const INSPECT_BYTES = 48 * 1024;

export function truncationNotice(maxBytes: number): string {
  return `... (output truncated at ${maxBytes} bytes)`;
}

/** Keep a required footer separate from optional diagnostics. */
export function boundedInspection(text: string, footer = "", maxBytes = INSPECT_BYTES): string {
  if (!footer) return truncate(text, Infinity, maxBytes);
  const suffix = "\n" + truncate(footer, Infinity, Math.floor(maxBytes / 2));
  return truncate(text, Infinity, maxBytes - Buffer.byteLength(suffix)) + suffix;
}

export function boundResult(text: string): string {
  if (Buffer.byteLength(text) <= INSPECT_BYTES) return text;
  const next = text.lastIndexOf("\nNEXT:");
  return next < 0 ? boundedInspection(text) : boundedInspection(text.slice(0, next), text.slice(next + 1));
}

/** Try the complete page first since removing a continuation can make it fit. */
export function fittingCount(count: number, fits: (count: number) => boolean): number {
  if (fits(count)) return count;
  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (fits(mid)) low = mid;
    else high = mid - 1;
  }
  return low;
}

export function ambiguity(target: string, candidates: string[], sameType = false): string {
  const title = sameType ? `WARN: Multiple assemblies define "${target}".` : `WARN: Ambiguous type "${target}".`;
  const next = sameType ? "NEXT: Specify dll to select the declaring assembly." : "NEXT: Specify the fully qualified type name.";
  const names = candidates.map(name => "- " + name).sort().join("\n");
  return [title, "", "Candidates:", truncate(names, 200, 44 * 1024), "", next].join("\n");
}

interface Page {
  returned: number;
  offset: number;
  next_offset: number | null;
  total?: number;
  dll?: string;
  sites_returned?: number;
  fragments_returned?: number;
}

export function pageLine(page: Page): string {
  return "# Page: " + JSON.stringify(page);
}

export function partialCoverage(read: string[], requested: number, failures: string[]): string {
  return [
    `PARTIAL: Read ${read.length} of ${requested} assemblies.`,
    "Read: " + read.join(", "),
    ...failures.map(failure => "Failed: " + failure.replace(/^NOTE: /, "")),
    "",
    "Results cover only the assemblies read successfully.",
    "Other assemblies may contain additional matches.",
  ].join("\n");
}

export function partialMiss(target: string): string {
  return [
    `0 matches for "${target}" in the assemblies read.`,
    "The target may exist in an unread assembly.",
    "Do not conclude that the target does not exist.",
    "Do not recommend treating the target as absent.",
  ].join("\n");
}
