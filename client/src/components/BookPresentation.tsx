import { useEffect, useState } from "react";

export type PresentationSlide = { title: string; bullets: string[]; takeaway: string };

type BookPresentationData = { title: string; author?: string; slides: PresentationSlide[] };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]!);
}

function createStandaloneHtml(title: string, slides: PresentationSlide[]) {
  const pages = slides.map((slide, index) => `<section class="slide"><div class="eyebrow">مدارك · ${String(index + 1).padStart(2, "0")} / ${slides.length}</div><h1>${escapeHtml(slide.title)}</h1><ul>${slide.bullets.map(bullet => `<li>${escapeHtml(bullet)}</li>`).join("")}</ul><p class="takeaway">${escapeHtml(slide.takeaway)}</p><footer>${escapeHtml(title)}</footer></section>`).join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} — عرض مدارك</title><style>@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap');*{box-sizing:border-box}body{margin:0;background:#e9eee8;color:#17332e;font-family:'IBM Plex Sans Arabic',sans-serif}.toolbar{position:sticky;top:0;background:#17332e;color:white;padding:12px 20px;display:flex;gap:10px;justify-content:center}.toolbar button{font:inherit;padding:9px 16px;border:1px solid #6f8a7e;border-radius:8px;background:#244c43;color:white;cursor:pointer}.deck{max-width:1100px;margin:28px auto}.slide{position:relative;aspect-ratio:16/9;background:#fffefa;border:1px solid #dfe5dc;border-radius:18px;margin:24px 0;padding:7% 8%;display:flex;flex-direction:column;justify-content:center;overflow:hidden;box-shadow:0 16px 50px #17332e12;break-after:page}.slide:before{content:'';position:absolute;right:0;top:0;bottom:0;width:9px;background:#16786a}.eyebrow{color:#16786a;font-weight:700;font-size:14px}.slide h1{font-size:clamp(26px,4vw,48px);line-height:1.4;margin:18px 0}.slide ul{padding-right:24px;margin:0;display:grid;gap:12px;font-size:clamp(16px,2vw,24px);line-height:1.65}.takeaway{margin:22px 0 0;padding:14px 18px;background:#e5f1ec;border-radius:10px;color:#286054;font-size:clamp(14px,1.7vw,20px)}footer{position:absolute;bottom:18px;left:8%;font-size:12px;color:#77877e}@media(max-width:700px){.deck{margin:10px}.slide{aspect-ratio:auto;min-height:65vh;padding:28px 24px}.slide h1{font-size:28px}.slide ul{font-size:17px}.toolbar{flex-wrap:wrap}}@media print{@page{size:landscape;margin:0}.toolbar{display:none}.deck{max-width:none;margin:0}.slide{width:100vw;height:100vh;aspect-ratio:auto;margin:0;border:0;border-radius:0;box-shadow:none;break-after:page;page-break-after:always;padding:7% 9%}.slide:last-child{break-after:auto;page-break-after:auto}.slide h1{font-size:32pt}.slide ul{font-size:20pt}.takeaway{font-size:16pt}}</style></head><body><div class="toolbar"><button onclick="window.print()">طباعة / حفظ PDF</button><button onclick="document.documentElement.requestFullscreen?.()">عرض ملء الشاشة</button></div><main class="deck">${pages}</main></body></html>`;
}

export function BookPresentationAction({ bookId, title, author, onError }: { bookId: number; title: string; author?: string; onError: (message: string) => void }) {
  const [presentation, setPresentation] = useState<BookPresentationData | null>(null);
  const [busy, setBusy] = useState(false);
  const create = async () => {
    setBusy(true);
    onError("");
    try {
      let token: string | null = null;
      try { token = sessionStorage.getItem("madarik-session"); } catch { /* storage may be unavailable */ }
      const response = await fetch(`/api/library/books/${bookId}/presentation`, {
        method: "POST",
        credentials: "include",
        headers: { "x-madarik-client": "web-app", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "تعذر إنشاء عرض الكتاب.");
      if (!Array.isArray(data.slides) || data.slides.length < 8 || data.slides.length > 12) throw new Error("عاد العرض بعدد شرائح غير صالح.");
      setPresentation(data);
    } catch (error) {
      onError(error instanceof Error ? error.message : "تعذر إنشاء عرض الكتاب.");
    } finally {
      setBusy(false);
    }
  };
  return <><div className="presentation-launch"><button className="outline" onClick={() => void create()} disabled={busy}>{busy ? "جارٍ إعداد الشرائح…" : "تحويل الكتاب إلى عرض تعليمي"}</button><small>عرض ويب قابل للتنزيل والطباعة إلى PDF</small></div>{presentation && <BookPresentation title={presentation.title} author={presentation.author} slides={presentation.slides} onClose={() => setPresentation(null)} />}</>;
}

export default function BookPresentation({ title, author, slides, onClose }: { title: string; author?: string; slides: PresentationSlide[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") setIndex(value => Math.min(slides.length - 1, value + 1));
      if (event.key === "ArrowLeft") setIndex(value => Math.max(0, value - 1));
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slides.length, onClose]);

  const download = () => {
    const html = createStandaloneHtml(title, slides);
    const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 70) || "عرض-مدارك"}.html`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  };
  const print = () => {
    const url = URL.createObjectURL(new Blob([createStandaloneHtml(title, slides)], { type: "text/html;charset=utf-8" }));
    const opened = window.open(url, "_blank");
    if (!opened) {
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 70) || "عرض-مدارك"}.html`;
      anchor.click();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const slide = slides[index];
  return <div className="presentation-overlay" role="dialog" aria-modal="true" aria-label={`عرض ${title}`} dir="rtl">
    <header className="presentation-toolbar"><div><strong>{title}</strong>{author && <small>{author}</small>}</div><div className="presentation-tools"><button className="outline" onClick={download}>تنزيل العرض HTML</button><button className="outline" onClick={print}>طباعة / حفظ PDF</button><button className="quiet" onClick={onClose}>إغلاق</button></div></header>
    <main className="presentation-main"><div className="presentation-slide"><span className="eyebrow">مدارك · عرض تعليمي · {String(index + 1).padStart(2, "0")} / {slides.length}</span><h1>{slide.title}</h1><ul>{slide.bullets.map((bullet, i) => <li key={i}>{bullet}</li>)}</ul><p className="presentation-takeaway">{slide.takeaway}</p><small className="presentation-book-title">{title}</small></div></main>
    <footer className="presentation-navigation"><button className="outline" onClick={() => setIndex(value => Math.max(0, value - 1))} disabled={index === 0}>السابق</button><span>{index + 1} من {slides.length}</span><button className="primary" onClick={() => setIndex(value => Math.min(slides.length - 1, value + 1))} disabled={index === slides.length - 1}>التالي</button></footer>
  </div>;
}
