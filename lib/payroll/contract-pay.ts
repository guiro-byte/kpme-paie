import {
  D,
  DEFAULT_MONTHLY_HOURS,
  monthlyHoursFromWeekly,
  monthlySalaryFromHourly,
} from "@nova/payroll-engine";
import { UserError } from "@/lib/errors";

export type SavedContractPay = {
  baseSalary: string;
  hourlyBaseSalary: string | null;
  monthlyHours: string | null;
};

function filled(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

/**
 * Hourly rate wins when it is filled. Otherwise the monthly base salary is kept.
 * The stored monthly amount is the hourly rate × the monthly hours, so the
 * employee file and the bulletin stay on the same figure.
 */
export function resolveSavedContractPay(input: {
  baseSalary?: string | null;
  hourlyBaseSalary?: string | null;
  weeklyHours?: string | number | null;
  monthlyHours?: string | null;
}): SavedContractPay {
  const hourly = filled(input.hourlyBaseSalary);
  const monthly = filled(input.baseSalary);
  if (hourly) {
    const hours = filled(input.monthlyHours) ?? monthlyHoursFromWeekly(input.weeklyHours ?? 40);
    return {
      hourlyBaseSalary: hourly,
      baseSalary: monthlySalaryFromHourly(hourly, hours).toString(),
      monthlyHours: hours,
    };
  }
  if (!monthly) {
    throw new UserError("Indiquez le salaire de base horaire ou le salaire de base mensuel.");
  }
  return {
    hourlyBaseSalary: null,
    baseSalary: monthly,
    monthlyHours: filled(input.monthlyHours),
  };
}

/** Pay inputs for one calculation. A monthly amendment replaces the hourly rate. */
export function payrollContractPay(
  contract: {
    baseSalary: { toString(): string };
    hourlyBaseSalary?: { toString(): string } | null;
    monthlyHours?: { toString(): string } | null;
  },
  amendment?: { baseSalary: { toString(): string } } | null,
): {
  baseSalary: string;
  hourlyBaseSalary: string | null;
  monthlyHours: string | null;
} {
  const amendmentReplacesHourly = Boolean(
    amendment && !new D(amendment.baseSalary.toString()).equals(new D(contract.baseSalary.toString())),
  );
  if (!amendmentReplacesHourly && contract.hourlyBaseSalary != null) {
    return {
      baseSalary: contract.baseSalary.toString(),
      hourlyBaseSalary: contract.hourlyBaseSalary.toString(),
      monthlyHours: contract.monthlyHours?.toString() ?? DEFAULT_MONTHLY_HOURS,
    };
  }
  return {
    baseSalary: (amendment?.baseSalary ?? contract.baseSalary).toString(),
    hourlyBaseSalary: null,
    monthlyHours: contract.monthlyHours?.toString() ?? null,
  };
}
