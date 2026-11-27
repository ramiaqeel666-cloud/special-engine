import type { DataReport, ColumnReport, NumericStats } from "../types/data-analysis";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

type Matrix = unknown[][];

function cleanCell(value: unknown): unknown {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string") return value.trim();
  return value;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const normalized = value.trim().replace(/\s/g, "").replace(/,/g, "");
  if (!normalized || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?%?$/i.test(normalized)) return null;
  const n = Number(normalized.replace(/%$/, ""));
  return Number.isFinite(n) ? n : null;
}

function isDateLike(value: unknown): boolean {
  if (typeof value !== "string") return value instanceof Date;
  const s = value.trim();
  if (!s || !/[\/-]/.test(s) || /^\d+(?:\.\d+)?$/.test(s)) return false;
  return !Number.isNaN(Date.parse(s));
}

function normalizeMatrix(matrix: Matrix, source: DataReport["source"]): DataReport {
  const nonEmptyRows = matrix.filter(row => row.some(v => cleanCell(v) !== ""));
  const maxWidth = nonEmptyRows.reduce((width, row) => Math.max(width, row.length), 0);
  if (nonEmptyRows.length < 2) throw new Error("يجب أن يحتوي الملف على صف عناوين وصف بيانات واحد على الأقل.");
  const header = nonEmptyRows[0].map((value, index) => {
    const name = String(cleanCell(value) || `عمود ${index + 1}`).slice(0, 100);
    return name;
  });
  const dataRows = nonEmptyRows.slice(1).map(row => header.map((_, index) => cleanCell(row[index])));
  if (!header.length) throw new Error("تعذر العثور على أعمدة في الملف.");

  const columns: ColumnReport[] = header.map((name, columnIndex) => {
    const values = dataRows.map(row => row[columnIndex]);
    const present = values.filter(value => value !== "" && value !== null && value !== undefined);
    const numbers = present.map(parseNumber).filter((value): value is number => value !== null);
    const dates = present.filter(isDateLike);
    const numeric = present.length > 0 && numbers.length / present.length >= 0.8;
    const date = !numeric && present.length > 0 && dates.length / present.length >= 0.8;
    const frequencies = new Map<string, number>();
    const distinct = new Set<string>();
    for (const value of present) {
      const key = String(value);
      distinct.add(key);
      frequencies.set(key, (frequencies.get(key) || 0) + 1);
    }
    const sortedFrequency = [...frequencies.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    let numericStats: NumericStats | undefined;
    if (numeric) {
      const sorted = [...numbers].sort((a, b) => a - b);
      const quantile = (p: number) => {
        const pos = (sorted.length - 1) * p;
        const lower = Math.floor(pos);
        const fraction = pos - lower;
        return sorted[lower] + (sorted[Math.min(lower + 1, sorted.length - 1)] - sorted[lower]) * fraction;
      };
      let sum = 0;
      let sumSquares = 0;
      for (const n of numbers) { sum += n; sumSquares += n * n; }
      const mean = sum / numbers.length;
      const q1 = quantile(0.25);
      const median = quantile(0.5);
      const q3 = quantile(0.75);
      const variance = Math.max(0, sumSquares / numbers.length - mean * mean);
      const lowerFence = q1 - 1.5 * (q3 - q1);
      const upperFence = q3 + 1.5 * (q3 - q1);
      numericStats = {
        count: numbers.length,
        min: sorted[0],
        max: sorted[sorted.length - 1],
        mean,
        median,
        standardDeviation: Math.sqrt(variance),
        q1,
        q3,
        outliers: numbers.filter(n => n < lowerFence || n > upperFence).length,
      };
    }
    return {
      name,
      type: numeric ? "رقمي" : date ? "تاريخ" : "نصي/فئوي",
      missing: values.length - present.length,
      distinct: distinct.size,
      numeric: numericStats,
      topValues: numeric ? [] : sortedFrequency.map(([value, count]) => ({ value, count })),
      dateRange: date ? {
        min: dates.map(value => value instanceof Date ? value.toISOString() : String(value)).sort()[0],
        max: dates.map(value => value instanceof Date ? value.toISOString() : String(value)).sort().at(-1) || "",
      } : undefined,
      columnIndex,
    };
  });

  let emptyCells = 0;
  const seen = new Set<string>();
  let duplicateRows = 0;
  for (const row of dataRows) {
    emptyCells += row.filter(v => v === "" || v === null || v === undefined).length;
    const signature = JSON.stringify(row);
    if (seen.has(signature)) duplicateRows++;
    else seen.add(signature);
  }
  return {
    source,
    rowCount: dataRows.length,
    columnCount: header.length,
    emptyCells,
    duplicateRows,
    columns,
  };
}

function jsonToMatrix(value: unknown): Matrix {
  if (Array.isArray(value)) {
    if (!value.length) return [];
    if (value.every(row => row && typeof row === "object" && !Array.isArray(row))) {
      const objects = value as Record<string, unknown>[];
      const keys = [...new Set(objects.flatMap(item => Object.keys(item)))];
      return [keys, ...objects.map(item => keys.map(key => item[key]))];
    }
    if (value.every(Array.isArray)) return value as Matrix;
    return [["القيمة"], ...value.map(item => [item])];
  }
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (Array.isArray(object.data)) return jsonToMatrix(object.data);
    return [["الحقل", "القيمة"], ...Object.entries(object).map(([key, item]) => [key, item])];
  }
  throw new Error("صيغة JSON غير مدعومة؛ استخدم مصفوفة سجلات أو كائن بيانات.");
}

async function readPdf(file: File, onProgress?: (message: string) => void): Promise<Matrix> {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const lines: string[][] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(`استخراج النص من صفحة PDF ${i} من ${pdf.numPages}…`);
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    const items = content.items.filter((item: any) => typeof item.str === "string" && item.str.trim()).map((item: any) => ({
      x: Number(item.transform?.[4] || 0),
      y: Number(item.transform?.[5] || 0),
      width: Number(item.width || 0),
      text: String(item.str).trim(),
    }));
    const groups: { y: number; items: typeof items }[] = [];
    for (const item of items) {
      let group = groups.find(candidate => Math.abs(candidate.y - item.y) <= 2.5);
      if (!group) { group = { y: item.y, items: [] }; groups.push(group); }
      group.items.push(item);
    }
    groups.sort((a, b) => b.y - a.y);
    for (const group of groups) {
      group.items.sort((a, b) => a.x - b.x);
      const cells: string[] = [];
      let current = "";
      let previousRight: number | null = null;
      for (const item of group.items) {
        if (current && previousRight !== null && item.x - previousRight > 28) {
          cells.push(current.trim());
          current = item.text;
        } else {
          current = `${current}${current ? " " : ""}${item.text}`;
        }
        previousRight = item.x + item.width;
      }
      if (current.trim()) cells.push(current.trim());
      if (cells.length) lines.push(cells.length > 1 ? cells : [cells.join(" ")]);
    }
    page.cleanup();
  }
  if (lines.length < 2) throw new Error("لم يُعثر على نص قابل للاستخراج في PDF. الملفات المصوّرة تحتاج OCR قبل تحليلها.");
  const widest = lines.reduce((width, row) => Math.max(width, row.length), 0);
  if (widest > 1) {
    const headerIndex = lines.findIndex(row => row.length === widest);
    const table = lines.slice(headerIndex);
    return table.map(row => Array.from({ length: widest }, (_, index) => row[index] || ""));
  }
  return [["النص"], ...lines];
}

export async function analyzeFile(file: File, onProgress?: (message: string) => void): Promise<DataReport> {
  if (file.size > MAX_FILE_BYTES) throw new Error("الحد الأقصى لحجم الملف 20 ميغابايت.");
  if (file.size === 0) throw new Error("الملف فارغ.");
  const name = file.name.toLowerCase();
  let matrix: Matrix;
  let source: DataReport["source"];
  if (name.endsWith(".json")) {
    onProgress?.("قراءة بيانات JSON محلياً…");
    try { matrix = jsonToMatrix(JSON.parse(await file.text())); }
    catch (error) { if (error instanceof SyntaxError) throw new Error("تعذر قراءة JSON؛ تحقق من سلامة الملف."); throw error; }
    source = "JSON";
  } else if (name.endsWith(".pdf")) {
    matrix = await readPdf(file, onProgress);
    source = "PDF نصي";
  } else if (/\.(xlsx|xls|csv|tsv|txt)$/.test(name)) {
    onProgress?.("قراءة الملف محلياً على جهازك…");
    const XLSX = await import("xlsx");
    const bytes = await file.arrayBuffer();
    const isText = /\.(csv|tsv|txt)$/.test(name);
    const workbook = XLSX.read(isText ? await file.text() : bytes, {
      type: isText ? "string" : "array",
      raw: true,
      cellDates: true,
      FS: name.endsWith(".tsv") ? "\t" : undefined,
      bookVBA: false,
    });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new Error("لم يُعثر على جدول في الملف.");
    const worksheet = workbook.Sheets[sheetName];
    if (worksheet["!ref"]) {
      const range = XLSX.utils.decode_range(worksheet["!ref"]);
    }
    matrix = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: "", raw: true }) as Matrix;
    source = name.endsWith(".xlsx") ? "XLSX" : name.endsWith(".xls") ? "XLS" : name.endsWith(".tsv") ? "TSV" : name.endsWith(".txt") ? "TXT" : "CSV";
  } else {
    throw new Error("الصيغ المدعومة: XLSX وCSV وTSV وJSON وTXT وPDF النصي.");
  }
  const report = normalizeMatrix(matrix, source);
  report.fileName = file.name;
  return report;
}
