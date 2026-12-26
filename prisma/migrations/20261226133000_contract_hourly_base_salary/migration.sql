-- Optional hourly base rate. When set, payroll pays this rate times the hours of the period.
ALTER TABLE "Contract" ADD COLUMN "hourlyBaseSalary" DECIMAL(16, 6);
