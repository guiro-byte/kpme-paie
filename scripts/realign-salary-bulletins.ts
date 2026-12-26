/**
 * Apply the hourly / monthly salary columns to every normal and Employer bulletin.
 *
 *   npx tsx --conditions=react-server scripts/realign-salary-bulletins.ts
 */
import "./load-env";
import { realignSalaryBulletinsForAllOrganizations } from "@/lib/payroll/realign-salary-bulletins";
import { db } from "@/lib/db";

async function main() {
  const result = await realignSalaryBulletinsForAllOrganizations();
  console.log(JSON.stringify(result));
  await db.$disconnect();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await db.$disconnect();
  process.exit(1);
});
