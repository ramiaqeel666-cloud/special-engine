export type NumericStats = {
  count: number;
  min: number;
  max: number;
  mean: number;
  median: number;
  standardDeviation: number;
  q1: number;
  q3: number;
  outliers: number;
};

export type ColumnReport = {
  name: string;
  type: "رقمي" | "تاريخ" | "نصي/فئوي";
  missing: number;
  distinct: number;
  numeric?: NumericStats;
  topValues: { value: string; count: number }[];
  dateRange?: { min: string; max: string };
  columnIndex: number;
};

export type DataReport = {
  source: "XLSX" | "XLS" | "CSV" | "TSV" | "JSON" | "TXT" | "PDF نصي";
  fileName?: string;
  rowCount: number;
  columnCount: number;
  emptyCells: number;
  duplicateRows: number;
  columns: ColumnReport[];
};
