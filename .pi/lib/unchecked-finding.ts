// Only validation gaps participate in field-save checks. Advisory warnings stay advisory.
export type PartialFindings = { warnings: string[]; partial: boolean; unchecked?: string[] };

export function unchecked(report: PartialFindings, message: string) {
  report.partial = true;
  report.warnings.push(message);
  report.unchecked?.push(message);
}
