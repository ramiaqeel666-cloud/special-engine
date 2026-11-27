import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { analyzeFile } from "../lib/analyzeData";
import type { DataReport } from "../types/data-analysis";
import BookPresentation, { type PresentationSlide } from "./BookPresentation";

const nf = new Intl.NumberFormat("ar", { maximumFractionDigits: 2 });
const format = (n: number) => nf.format(n);

function privacySafeLabel(label: string, index: number) {
  const sensitive = /(اسم|name|email|بريد|هاتف|جوال|phone|mobile|identity|هوية|رقم.*(حساب|بطاقة|وطني)|address|عنوان|customer|عميل)/i.test(label);
  return sensitive ? `حقل حساس ${index + 1}` : label.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 70);
}

function compactReport(report: DataReport) {
  return {
    rowCount: report.rowCount,
    columnCount: report.columnCount,
    emptyCells: report.emptyCells,
    duplicateRows: report.duplicateRows,
    columns: report.columns.filter((_, index) => report.columns.length <= 24 || index % Math.ceil(report.columns.length / 24) === 0).slice(0, 24).map((column, index) => ({
      name: privacySafeLabel(column.name, index),
      type: column.type,
      missing: column.missing,
      distinct: column.distinct,
      numeric: column.numeric ? {
        count: column.numeric.count,
        min: column.numeric.min,
        max: column.numeric.max,
        mean: column.numeric.mean,
        median: column.numeric.median,
        standardDeviation: column.numeric.standardDeviation,
        q1: column.numeric.q1,
        q3: column.numeric.q3,
        outliers: column.numeric.outliers,
      } : null,
      topCounts: column.type === "نصي/فئوي" ? column.topValues.slice(0, 5).map(item => item.count) : [],
      dateRange: column.dateRange ? { min: column.dateRange.min, max: column.dateRange.max } : null,
    })),
  };
}

export default function DataAnalysisPanel({ onError }: { onError: (message: string) => void }) {
  const [report, setReport] = useState<DataReport | null>(null);
  const [columnPage, setColumnPage] = useState(0);
  const columnPageSize = 50;
  const visibleColumns = useMemo(() => report?.columns.slice(columnPage * columnPageSize, (columnPage + 1) * columnPageSize) || [], [report, columnPage]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [interpretation, setInterpretation] = useState<{ observations: string[]; limitations: string[]; recommendations: string[] } | null>(null);
  const [interpreting, setInterpreting] = useState(false);
  const [presenting, setPresenting] = useState(false);
  const [presentation, setPresentation] = useState<{ title: string; slides: PresentationSlide[] } | null>(null);
  const numericColumns = useMemo(() => report?.columns.filter(column => column.numeric) || [], [report]);
  const categorical = useMemo(() => report?.columns.find(column => column.type === "نصي/فئوي" && column.topValues.length > 0), [report]);

  const readFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setProgress("بدء فحص الملف…");
    setInterpretation(null);
    onError("");
    try {
      const result = await analyzeFile(file, setProgress);
      setReport(result);
      setColumnPage(0);
      setProgress("");
    } catch (error) {
      setReport(null);
      onError(error instanceof Error ? error.message : "تعذر تحليل الملف.");
    } finally {
      setBusy(false);
    }
  };

  const explain = async () => {
    if (!report) return;
    setInterpreting(true);
    onError("");
    try {
      const token = (() => { try { return sessionStorage.getItem("madarik-session"); } catch { return null; } })();
      const response = await fetch("/api/library/analyze", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "x-madarik-client": "web-app", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ analysis: compactReport(report) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذر إعداد التفسير الذكي.");
      setInterpretation(result.interpretation);
    } catch (error) {
      onError(error instanceof Error ? error.message : "تعذر إعداد التفسير الذكي.");
    } finally {
      setInterpreting(false);
    }
  };

  const createPresentation = async () => {
    if (!report) return;
    setPresenting(true);
    onError("");
    try {
      const token = (() => { try { return sessionStorage.getItem("madarik-session"); } catch { return null; } })();
      const response = await fetch("/api/library/file-presentation", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "x-madarik-client": "web-app", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ fileName: report.fileName, analysis: compactReport(report) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "تعذر إنشاء عرض الملف.");
      if (!Array.isArray(result.slides) || result.slides.length < 8 || result.slides.length > 12) throw new Error("عاد العرض بعدد شرائح غير صالح.");
      setPresentation({ title: result.title || report.fileName, slides: result.slides });
    } catch (error) {
      onError(error instanceof Error ? error.message : "تعذر إنشاء عرض الملف.");
    } finally {
      setPresenting(false);
    }
  };

  const clear = () => { setReport(null); setColumnPage(0); setInterpretation(null); setPresentation(null); setProgress(""); };

  return <section className="data-analysis" dir="rtl">
    <div className="welcome analysis-welcome"><span className="eyebrow">أدوات المشترك</span><h1>افهم بيانات ملفك.</h1><p>ارفع جدولك لتحصل على إحصاءات وتوزيعات واضحة؛ تتم القراءة والتحليل على جهازك.</p></div>
    {!report && <div className="analysis-upload">
      <div className="analysis-upload-copy"><span className="analysis-symbol">∑</span><h2>تحليل ملف بيانات</h2><p>يدعم XLSX وXLS وCSV وTSV وJSON وTXT وPDF النصي (استخراج أعمدته تقريبي وقد لا يطابق تخطيط الصفحة).</p><p className="muted">الحجم حتى 20 ميغابايت، ولا يوجد سقف ثابت لعدد الصفوف أو الأعمدة؛ الملفات الكبيرة تعتمد على موارد جهازك. لا تُحلّل ملفات PDF المصوّرة كجداول.</p></div>
      <label className="primary file-picker">{busy ? "جارٍ التحليل…" : "اختر ملفاً من جهازك"}<input type="file" accept=".xlsx,.xls,.csv,.tsv,.json,.txt,.pdf" disabled={busy} onChange={event => { void readFile(event.target.files?.[0]); event.currentTarget.value = ""; }}/></label>
      {progress && <p className="analysis-progress" aria-live="polite">{progress}</p>}
      <p className="privacy-note"><strong>خصوصيتك:</strong> لا يُرفع الملف ولا تُحفظ صفوفه. التفسير الذكي اختياري؛ يرسل إحصاءات مجمعة فقط بعد ضغطك عليه.</p>
    </div>}

    {report && <>
      <div className="analysis-report-head"><div><span className="eyebrow">تقرير مؤقت · {report.source}</span><h2>{report.fileName}</h2></div><button className="quiet" onClick={clear}>مسح الملف والنتيجة</button></div>
      <div className="analysis-kpis"><div><small>صفوف البيانات</small><strong>{format(report.rowCount)}</strong></div><div><small>الأعمدة</small><strong>{format(report.columnCount)}</strong></div><div><small>خلايا فارغة</small><strong>{format(report.emptyCells)}</strong></div><div><small>صفوف متكررة</small><strong>{format(report.duplicateRows)}</strong></div></div>
      {categorical && <article className="analysis-card"><div className="analysis-card-title"><div><span className="eyebrow">التوزيع الأكثر شيوعاً</span><h3>{categorical.name}</h3></div><small>أعلى 8 قيم · {categorical.distinct} قيمة مختلفة</small></div><div className="category-bars">{categorical.topValues.map(item => <div className="category-bar-row" key={item.value}><span title={item.value}>{item.value}</span><div><i style={{ width: `${Math.max(2, item.count / categorical.topValues[0].count * 100)}%` }}/></div><b>{format(item.count)}</b></div>)}</div></article>}
      {numericColumns.length > 0 && <article className="analysis-card"><div className="analysis-card-title"><div><span className="eyebrow">ملخص الأعمدة الرقمية</span><h3>التوزيع العددي</h3></div></div><div className="numeric-chart"><ResponsiveContainer width="100%" height={220}><BarChart data={numericColumns.slice(0, 12).map(column => ({ name: column.name, average: column.numeric!.mean, median: column.numeric!.median }))} margin={{ top: 12, right: 6, left: 0, bottom: 25 }}><CartesianGrid strokeDasharray="3 3" vertical={false}/><XAxis dataKey="name" tick={{ fontSize: 11 }} angle={-18} textAnchor="end" interval={0}/><YAxis tick={{ fontSize: 10 }}/><Tooltip formatter={(value: number) => format(value)}/><Bar dataKey="average" name="المتوسط" fill="#16786a" radius={[5,5,0,0]}/><Bar dataKey="median" name="الوسيط" fill="#d7ad68" radius={[5,5,0,0]}/></BarChart></ResponsiveContainer></div></article>}
      <article className="analysis-card"><div className="analysis-card-title"><div><span className="eyebrow">تفاصيل الحقول</span><h3>الإحصاءات الوصفية</h3></div></div><div className="analysis-table-wrap"><table className="analysis-table"><thead><tr><th>الحقل</th><th>النوع</th><th>فارغ</th><th>مختلف</th><th>المدى / المتوسط</th><th>الوسيط</th><th>قيم شاذة*</th></tr></thead><tbody>{visibleColumns.map(column => <tr key={column.columnIndex}><td>{column.name}</td><td>{column.type}</td><td>{format(column.missing)}</td><td>{format(column.distinct)}</td><td>{column.numeric ? `${format(column.numeric.min)} – ${format(column.numeric.max)} / ${format(column.numeric.mean)}` : column.dateRange ? `${column.dateRange.min} – ${column.dateRange.max}` : "—"}</td><td>{column.numeric ? format(column.numeric.median) : "—"}</td><td>{column.numeric ? format(column.numeric.outliers) : "—"}</td></tr>)}</tbody></table></div><div className="analysis-actions"><button className="quiet" disabled={columnPage===0} onClick={()=>setColumnPage(page=>Math.max(0,page-1))}>الحقول السابقة</button><span>عرض الحقول {format(columnPage*columnPageSize+1)}–{format(Math.min((columnPage+1)*columnPageSize,report.columnCount))} من {format(report.columnCount)}</span><button className="quiet" disabled={(columnPage+1)*columnPageSize>=report.columnCount} onClick={()=>setColumnPage(page=>page+1)}>الحقول التالية</button></div><small className="analysis-footnote">* القيم الشاذة محددة بطريقة المجال الربيعي 1.5× IQR، ولا تعني بالضرورة وجود خطأ.</small></article>
      <div className="analysis-actions"><button className="primary" onClick={explain} disabled={interpreting}>{interpreting ? "جارٍ إعداد التفسير…" : "إعداد تفسير عربي ذكي"}</button><button className="outline" onClick={()=>void createPresentation()} disabled={presenting}>{presenting ? "جارٍ إنشاء العرض…" : "إنشاء عرض تقديمي لهذا الملف"}</button><span>العرض والتفسير اختياريان؛ يُرسل للخادم ملخص إحصائي وأسماء حقول منقحة فقط، لا الصفوف أو القيم الخام.</span></div>
      {presentation && <BookPresentation title={presentation.title} slides={presentation.slides} onClose={()=>setPresentation(null)} />}
      {interpretation && <article className="analysis-card interpretation"><span className="eyebrow">تفسير عربي</span>{interpretation.observations.length > 0 && <><h3>ما الذي تُظهره البيانات؟</h3><ul>{interpretation.observations.map((item, i) => <li key={i}>{item}</li>)}</ul></>}{interpretation.limitations.length > 0 && <><h3>حدود القراءة</h3><ul>{interpretation.limitations.map((item, i) => <li key={i}>{item}</li>)}</ul></>}{interpretation.recommendations.length > 0 && <><h3>خطوات مقترحة</h3><ul>{interpretation.recommendations.map((item, i) => <li key={i}>{item}</li>)}</ul></>}</article>}
      <p className="privacy-note"><strong>ملاحظة الخصوصية:</strong> يعالج المتصفح ملفك محلياً. مسح التقرير يزيله من الشاشة؛ لا توجد نسخة محفوظة في حسابك. حجم الملف الأقصى 20 ميغابايت لتفادي استنزاف ذاكرة الجهاز.</p>
    </>}
  </section>;
}
