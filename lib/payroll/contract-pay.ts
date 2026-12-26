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

/**
 * A stored salary below this amount is an hourly rate.
 * Older contracts kept that rate in the monthly field, before the hourly field existed.
 * Monthly wages in this payroll start well above it.
 */
export const HOURLY_RATE_CEILING = 10_000;

function hourlyScale(value: string): boolean {
  const amount = new D(value);
  return amount.greaterThan(0) && amount.lessThan(HOURLY_RATE_CEILING);
}

function hoursOf(monthlyHours: { toString(): string } | null | undefined): string {
  return monthlyHours?.toString() ?? DEFAULT_MONTHLY_HOURS;
}

function hourlyPay(rate: string, monthlyHours: string): {
  baseSalary: string;
  hourlyBaseSalary: string;
  monthlyHours: string;
} {
  return {
    hourlyBaseSalary: rate,
    baseSalary: monthlySalaryFromHourly(rate, monthlyHours).toString(),
    monthlyHours,
  };
}

/**
 * Pay inputs for one calculation.
 * The hourly field wins when it is filled. A salary stored only as an hourly
 * rate is used the same way. A monthly amendment replaces the hourly rate.
 */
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
  const hours = hoursOf(contract.monthlyHours);
  const contractAmount = contract.baseSalary.toString();
  const amendmentAmount = amendment?.baseSalary.toString() ?? null;
  const amendmentDiffers = Boolean(
    amendmentAmount && !new D(amendmentAmount).equals(new D(contractAmount)),
  );

  if (amendmentDiffers && amendmentAmount) {
    if (hourlyScale(amendmentAmount)) return hourlyPay(amendmentAmount, hours);
    return {
      baseSalary: amendmentAmount,
      hourlyBaseSalary: null,
      monthlyHours: contract.monthlyHours?.toString() ?? null,
    };
  }

  if (contract.hourlyBaseSalary != null) {
    return {
      baseSalary: contractAmount,
      hourlyBaseSalary: contract.hourlyBaseSalary.toString(),
      monthlyHours: hours,
    };
  }

  if (hourlyScale(contractAmount)) return hourlyPay(contractAmount, hours);

  return {
    baseSalary: contractAmount,
    hourlyBaseSalary: null,
    monthlyHours: contract.monthlyHours?.toString() ?? null,
  };
}
