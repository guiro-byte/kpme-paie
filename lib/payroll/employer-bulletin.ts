import { HOURLY_BASE_FORMULA } from "@nova/payroll-engine";
import { isBaseSalaryPayslipLine, isHourlyBaseSalaryLine } from "@/lib/labels";

type EmployerLine = {
  code: string;
  label: string;
  section: string;
  base: string | null;
  rate: string | null;
  amount: string;
  formula: string | null;
  note: string | null;
  sortOrder: number;
};

/** Old Employer lines stored hours in Base and the hourly rate in Taux. */
export function employerSalaryColumnsSwapped(line: {
  base: string | null;
  rate: string | null;
  note: string | null;
}): boolean {
  const base = Number(String(line.base ?? "").replace(",", "."));
  const rate = Number(String(line.rate ?? "").replace(",", "."));
  if (!Number.isFinite(base) || !Number.isFinite(rate) || base <= 0 || rate <= 0) return false;
  const noteHours = line.note?.match(/^\s*([\d.,]+)\s*h\s*×/i)?.[1];
  if (!noteHours) return false;
  const hours = Number(noteHours.replace(",", "."));
  return Number.isFinite(hours) && Math.abs(base - hours) < 0.001 && rate > base;
}

/**
 * Bulletin Employer pays the company salary rubrique.
 * The calculated Base and Taux are kept: hourly salary with Taux 173,33,
 * or monthly salary with Taux 1.
 */
export function employerBulletinLines<T extends EmployerLine>(
  lines: T[],
  _monthlyHours: string | null | undefined,
  salaryItem: { code: string; label: string },
): T[] {
  const hourly = lines.find((line) => line.section === "EARNING" && isHourlyBaseSalaryLine(line));
  const salary = lines.find((line) => line.section === "EARNING" && isBaseSalaryPayslipLine(line));
  const rest = lines.filter(
    (line) =>
      !(line.section === "EARNING" && (isHourlyBaseSalaryLine(line) || isBaseSalaryPayslipLine(line))),
  );
  const source = salary ?? hourly;
  if (!source) return rest;

  const paidAmount = salary?.amount?.trim() || hourly?.amount?.trim() || source.amount;
  const paid = {
    ...source,
    code: salaryItem.code,
    label: salaryItem.label,
    base: salary?.base?.trim() || hourly?.base?.trim() || source.base,
    rate: salary?.rate?.trim() || hourly?.rate?.trim() || source.rate,
    amount: paidAmount,
    formula: source.formula?.trim() || HOURLY_BASE_FORMULA,
    note: source.note,
    sortOrder: salary?.sortOrder ?? hourly?.sortOrder ?? 1,
  };
  return [paid, ...rest];
}
