import "server-only";
import { D, DEFAULT_MONTHLY_HOURS, salaryBulletinColumns } from "@nova/payroll-engine";
import { db } from "@/lib/db";
import { toIsoDate } from "@/lib/format";
import { isBaseSalaryPayslipLine } from "@/lib/labels";
import { payrollContractPay } from "@/lib/payroll/contract-pay";
import { withClosedPayslipWriteTx } from "@/lib/payroll/closed-writes";
import { refreshPayslipStatutoryAmounts } from "@/lib/payroll/recurring-lines";

const realignGlobal = globalThis as unknown as {
  salaryBulletinsAligned?: Promise<void> | null;
};

function sameAmount(stored: { toString(): string } | null, next: string): boolean {
  if (stored == null) return false;
  return new D(stored.toString()).equals(new D(next));
}

function earlierDate(left: Date | null, right: Date | null): Date | null {
  if (!left) return right;
  if (!right) return left;
  return left.getTime() <= right.getTime() ? left : right;
}

/**
 * Apply the salary Base / Taux rule to every normal and Employer bulletin.
 * Hourly pay: Base = hourly rate, Taux = monthly hours.
 * Monthly pay: Base = monthly salary, Taux = 1.
 */
export async function realignSalaryBulletinsForAllOrganizations(): Promise<{
  updated: number;
  amountsChanged: number;
}> {
  const payslips = await db.payslip.findMany({
    where: { type: { in: ["NORMAL", "EMPLOYER"] } },
    include: {
      period: { select: { year: true, month: true, status: true } },
      employee: { select: { exitDate: true } },
      contract: { include: { amendments: { orderBy: { effectiveDate: "desc" } } } },
      lines: true,
    },
  });

  let updated = 0;
  let amountsChanged = 0;

  for (const payslip of payslips) {
    const contract = payslip.contract;
    if (!contract) continue;
    const periodEnd = new Date(Date.UTC(payslip.period.year, payslip.period.month, 0));
    const amendment = contract.amendments.find((row) => row.effectiveDate.getTime() <= periodEnd.getTime());
    const pay = payrollContractPay(contract, amendment);
    const end = earlierDate(contract.endDate, payslip.employee.exitDate);
    let columns;
    try {
      columns = salaryBulletinColumns({
        baseSalary: pay.baseSalary,
        hourlyBaseSalary: pay.hourlyBaseSalary,
        monthlyHours: pay.monthlyHours ?? DEFAULT_MONTHLY_HOURS,
        legalMonthlyHours: DEFAULT_MONTHLY_HOURS,
        year: payslip.period.year,
        month: payslip.period.month,
        startDate: toIsoDate(contract.startDate),
        endDate: end ? toIsoDate(end) : null,
      });
    } catch {
      continue;
    }

    const line = payslip.lines.find((row) => row.section === "EARNING" && isBaseSalaryPayslipLine(row));
    if (!line) continue;

    const base = columns.base.toString();
    const rate = columns.rate.toString();
    const amount = columns.amount.toString();
    const formula = columns.note ? null : "BASE * RATE";
    const note = columns.note;
    const unchanged =
      sameAmount(line.base, base) &&
      sameAmount(line.rate, rate) &&
      sameAmount(line.amount, amount) &&
      (line.formula ?? null) === formula &&
      (line.note ?? null) === note;
    if (unchanged) continue;

    const amountChanged = !sameAmount(line.amount, amount);
    const written = await withClosedPayslipWriteTx(payslip.period.status === "CLOSED", async (tx) => {
      const result = await tx.payslipLine.updateMany({
        where: { id: line.id },
        data: { base, rate, amount, formula, note },
      });
      return result.count;
    });
    if (written === 0) continue;
    updated += 1;
    if (amountChanged) {
      amountsChanged += 1;
      await refreshPayslipStatutoryAmounts(payslip.organizationId, payslip.id);
    }
  }

  return { updated, amountsChanged };
}

/** Run the salary realignment once per server process. */
export async function ensureSalaryBulletinsAligned(): Promise<void> {
  if (!realignGlobal.salaryBulletinsAligned) {
    realignGlobal.salaryBulletinsAligned = realignSalaryBulletinsForAllOrganizations()
      .then(() => undefined)
      .catch((error) => {
        realignGlobal.salaryBulletinsAligned = null;
        throw error;
      });
  }
  await realignGlobal.salaryBulletinsAligned;
}
