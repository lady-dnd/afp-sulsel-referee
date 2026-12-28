import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const root = process.cwd();
const routeFiles = [
  "src/routes/events.index.tsx",
  "src/routes/approvals.tsx",
  "src/routes/user-approvals.tsx",
  "src/routes/clubs.index.tsx",
  "src/routes/schools.index.tsx",
  "src/routes/players.index.tsx",
  "src/routes/referees.index.tsx",
  "src/routes/admin.id-cards.tsx",
];

describe("responsive large-data table contract", () => {
  it("keeps priority data routes on the shared responsive table", () => {
    routeFiles.forEach((relativePath) => {
      const source = readFileSync(`${root}/${relativePath}`, "utf8");
      expect(source, relativePath).toContain("ResponsiveDataTable");
      expect(source, relativePath).toContain("renderMobileCard");
      expect(source, relativePath).toContain("rowActions");
    });
  });

  it("defines desktop and mobile action surfaces in the shared table component", () => {
    const source = readFileSync(`${root}/src/components/ui/responsive-data-table.tsx`, "utf8");
    expect(source).toContain("hidden overflow-x-auto rounded-md border md:block");
    expect(source).toContain("grid gap-3 md:hidden");
    expect(source).toContain("onPageChange");
  });
});
