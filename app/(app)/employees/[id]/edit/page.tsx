import { notFound } from "next/navigation";
import { EmployeeForm } from "@/components/employees/employee-form";
import { PageHeader } from "@/components/ui/page";
import { pathsFor } from "@/lib/auth/app-paths";
import { requirePagePermission } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { loadEmployeeFormOptions } from "@/lib/employees/options";
import { toIsoDate } from "@/lib/format";
import { payrollContractPay } from "@/lib/payroll/contract-pay";
import { updateEmployee } from "../../actions";

/** Auth + DB reads: Instant Navigations would flag every hop under the shell. */
export const instant = false;

export const metadata = { title: "Modifier le salarié" };

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePagePermission("employee:write");
  const [employee, options] = await Promise.all([
    db.employee.findFirst({
      where: { id, organizationId: session.organizationId },
      include: {
        contracts: {
          orderBy: { startDate: "desc" },
          take: 1,
          include: {
            amendments: {
              where: { effectiveDate: { lte: new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`) } },
              orderBy: { effectiveDate: "desc" },
              take: 1,
            },
          },
        },
      },
    }),
    loadEmployeeFormOptions(session.organizationId),
  ]);
  if (!employee) notFound();
  const employeesBase = pathsFor(session.role).employees;
  const contract = employee.contracts[0];
  const pay = contract ? payrollContractPay(contract, contract.amendments[0]) : null;

  return (
    <>
      <PageHeader title={`Modifier ${employee.lastName} ${employee.firstName}`} description={`Matricule ${employee.matricule}`} />
      <EmployeeForm
        mode="edit"
        action={updateEmployee.bind(null, employee.id)}
        options={{ ...options, managers: options.managers.filter((m) => m.id !== employee.id) }}
        canSalary={session.permissions.has("employee:salary")}
        cancelHref={`${employeesBase}/${employee.id}`}
        values={{
          ...employee,
          childrenCount: String(employee.childrenCount),
          taxParts: employee.taxParts.toString(),
          emergencyContactName: employee.emergencyContactName,
          emergencyContactPhone: employee.emergencyContactPhone,
          birthDate: employee.birthDate ? toIsoDate(employee.birthDate) : undefined,
          hireDate: toIsoDate(employee.hireDate),
          seniorityDate: employee.seniorityDate ? toIsoDate(employee.seniorityDate) : undefined,
          exitDate: employee.exitDate ? toIsoDate(employee.exitDate) : undefined,
          leaveStartDate: employee.leaveStartDate ? toIsoDate(employee.leaveStartDate) : undefined,
          leaveReturnDate: employee.leaveReturnDate ? toIsoDate(employee.leaveReturnDate) : undefined,
          hourlyBaseSalary: pay?.hourlyBaseSalary ?? "",
          baseSalary: pay?.baseSalary ?? "",
        }}
      />
    </>
  );
}
