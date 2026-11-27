import { describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";

vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "worker.js" }));

import { analyzeFile } from "./analyzeData";

const csvFile = (name: string, text: string) => new File([text], name, { type: "text/plain" });

describe("analyzeFile", () => {
  it("computes descriptive statistics and duplicate/missing counts from CSV locally", async () => {
    const report = await analyzeFile(csvFile("scores.csv", "score,group\n10,A\n20,B\n20,B\n,A\n"));
    expect(report.source).toBe("CSV");
    expect(report.rowCount).toBe(4);
    expect(report.columnCount).toBe(2);
    expect(report.emptyCells).toBe(1);
    expect(report.duplicateRows).toBe(1);
    expect(report.columns[0].numeric?.mean).toBeCloseTo(50 / 3);
    expect(report.columns[0].numeric?.median).toBe(20);
    expect(report.columns[0].numeric?.outliers).toBe(0);
    expect(report.columns[1].topValues[0]).toEqual({ value: "A", count: 2 });
  });

  it("reads JSON record arrays and XLSX workbooks", async () => {
    const json = await analyzeFile(csvFile("grades.json", JSON.stringify([{ grade: 70, unit: "أ" }, { grade: 90, unit: "ب" }])));
    expect(json.source).toBe("JSON");
    expect(json.rowCount).toBe(2);
    expect(json.columns[0].numeric?.mean).toBe(80);

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["score", "group"], [12, "A"], [18, "B"]]), "Results");
    const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
    const xlsx = await analyzeFile(new File([bytes], "results.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    expect(xlsx.source).toBe("XLSX");
    expect(xlsx.rowCount).toBe(2);
    expect(xlsx.columns[0].numeric?.mean).toBe(15);

    const legacyBytes = XLSX.write(workbook, { type: "array", bookType: "biff8" });
    const legacy = await analyzeFile(new File([legacyBytes], "results.xls", { type: "application/vnd.ms-excel" }));
    expect(legacy.source).toBe("XLS");
    expect(legacy.columns[0].numeric?.mean).toBe(15);
  });

  it("analyzes tables wider than the former 50-column limit", async () => {
    const headers = Array.from({ length: 75 }, (_, index) => `c${index + 1}`);
    const text = `${headers.join(",")}\n${headers.map(() => "1").join(",")}\n`;
    const report = await analyzeFile(csvFile("wide.csv", text));
    expect(report.columnCount).toBe(75);
    expect(report.columns[74].numeric?.mean).toBe(1);
  });

  it("analyzes more than 100,000 rows without a fixed row cap", async () => {
    const text = `score\n${"1\n".repeat(100_001)}`;
    const report = await analyzeFile(csvFile("long.csv", text));
    expect(report.rowCount).toBe(100_001);
    expect(report.columns[0].numeric?.mean).toBe(1);
  });
});
