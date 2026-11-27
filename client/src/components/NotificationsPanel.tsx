import { useCallback, useEffect, useState, type FormEvent } from "react";

type Role = "admin" | "member";
type Kind = "info" | "success" | "warning";
type SiteNotification = {
  id: number;
  title: string;
  message: string;
  kind: Kind;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};

const kindLabels: Record<Kind, string> = { info: "معلومة", success: "تحديث", warning: "تنبيه" };
class RequestError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

async function request(path: string, method = "GET", body?: unknown) {
  const token = (() => { try { return sessionStorage.getItem("madarik-session"); } catch { return null; } })();
  const response = await fetch(`/api/library${path}`, {
    method,
    credentials: "include",
    headers: {
      "x-madarik-client": "web-app",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new RequestError(result.error || "تعذر تنفيذ الطلب.", response.status);
  return result;
}

function NotificationCard({
  item,
  admin,
  onSave,
  onToggle,
}: {
  item: SiteNotification;
  admin: boolean;
  onSave: (id: number, patch: Partial<SiteNotification>) => Promise<void>;
  onToggle: (item: SiteNotification) => Promise<void>;
}) {
  const [title, setTitle] = useState(item.title);
  const [message, setMessage] = useState(item.message);
  const [kind, setKind] = useState<Kind>(item.kind);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setTitle(item.title);
    setMessage(item.message);
    setKind(item.kind);
  }, [item.title, item.message, item.kind]);

  const save = async () => {
    setSaving(true);
    try {
      await onSave(item.id, { title, message, kind });
    } finally {
      setSaving(false);
    }
  };

  return (
    <article className={`notification-card notification-${item.kind}${item.active ? "" : " notification-inactive"}`}>
      <div className="notification-card-meta">
        <span className="notification-kind">{kindLabels[item.kind]}</span>
        <span>{new Date(item.createdAt).toLocaleDateString("ar")}</span>
        {admin && <span className={item.active ? "notification-state active" : "notification-state"}>{item.active ? "مفعّل" : "متوقف"}</span>}
      </div>
      {admin ? (
        <div className="notification-editor">
          <input aria-label="عنوان الإشعار" maxLength={120} value={title} onChange={event => setTitle(event.target.value)} />
          <textarea aria-label="رسالة الإشعار" maxLength={3000} rows={4} value={message} onChange={event => setMessage(event.target.value)} />
          <div className="notification-controls">
            <select aria-label="نوع الإشعار" value={kind} onChange={event => setKind(event.target.value as Kind)}>
              {Object.entries(kindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button className="outline" disabled={saving} onClick={() => void save()}>{saving ? "جارٍ الحفظ…" : "حفظ التعديل"}</button>
            <button className={item.active ? "quiet" : "primary"} disabled={saving} onClick={() => void onToggle(item)}>{item.active ? "إيقاف الإشعار" : "تفعيله"}</button>
          </div>
        </div>
      ) : (
        <>
          <h3>{item.title}</h3>
          <p>{item.message}</p>
        </>
      )}
    </article>
  );
}

export default function NotificationsPanel({
  role,
  onError,
  onNotice,
  onCountChange,
}: {
  role: Role;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
  onCountChange: (count: number) => void;
}) {
  const [items, setItems] = useState<SiteNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const admin = role === "admin";

  const load = useCallback(async () => {
    try {
      const result = await request("/notifications");
      setItems(result.notifications || []);
      onCountChange(Number(result.activeCount) || 0);
    } catch (error) {
      if (error instanceof RequestError && error.status === 401) {
        setItems([]);
        onCountChange(0);
      }
      onError(error instanceof Error ? error.message : "تعذر تحميل الإشعارات.");
    } finally {
      setLoading(false);
    }
  }, [onCountChange, onError]);

  useEffect(() => {
    void load();
    if (admin) return;
    const timer = window.setInterval(() => void load(), 60_000);
    return () => window.clearInterval(timer);
  }, [admin, load]);

  const save = async (id: number, patch: Partial<SiteNotification>) => {
    try {
      await request(`/notifications/${id}`, "PATCH", patch);
      onNotice("تم حفظ الإشعار.");
      await load();
    } catch (error) {
      onError(error instanceof Error ? error.message : "تعذر حفظ الإشعار.");
    }
  };

  const toggle = async (item: SiteNotification) => {
    try {
      await request(`/notifications/${item.id}`, "PATCH", { active: !item.active });
      onNotice(item.active ? "تم إيقاف الإشعار عن المشتركين." : "تم تفعيل الإشعار للمشتركين.");
      await load();
    } catch (error) {
      onError(error instanceof Error ? error.message : "تعذر تغيير حالة الإشعار.");
    }
  };

  const create = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setSubmitting(true);
    try {
      await request("/notifications", "POST", {
        title: String(data.get("title") || ""),
        message: String(data.get("message") || ""),
        kind: String(data.get("kind") || "info"),
        active: data.get("active") === "on",
      });
      form.reset();
      onNotice("تم إنشاء الإشعار وحفظه.");
      await load();
    } catch (error) {
      onError(error instanceof Error ? error.message : "تعذر إنشاء الإشعار.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="notifications-panel" dir="rtl">
      <div className="welcome">
        <span className="eyebrow">إعلانات داخل مدارك</span>
        <h1>{admin ? "رسالة واضحة، لكل المشتركين." : "آخر ما يهمك في مدارك."}</h1>
        <p>{admin ? "أنشئ إعلاناً للمشتركين أو أوقفه متى شئت. الإشعارات لا تُرسل خارج الموقع." : "تظهر هنا الإشعارات التي فعّلها المالك للمشتركين."}</p>
      </div>

      {admin && (
        <form className="notification-create" onSubmit={create}>
          <h2>إشعار جديد</h2>
          <label>العنوان<input name="title" maxLength={120} required placeholder="مثال: إضافة مادة جديدة" /></label>
          <label>نص الإشعار<textarea name="message" maxLength={3000} rows={4} required placeholder="اكتب التفاصيل التي تريد إيصالها للمشتركين" /></label>
          <div className="notification-controls">
            <label>نوع الإشعار<select name="kind" defaultValue="info"><option value="info">معلومة</option><option value="success">تحديث</option><option value="warning">تنبيه</option></select></label>
            <label className="notification-checkbox"><input type="checkbox" name="active" defaultChecked />فعّال ويظهر للمشتركين فوراً</label>
            <button className="primary" disabled={submitting}>{submitting ? "جارٍ الحفظ…" : "إنشاء الإشعار"}</button>
          </div>
        </form>
      )}

      <div className="notification-list-heading"><h2>{admin ? "الإشعارات المحفوظة" : "الإشعارات النشطة"}</h2><span>{items.length}</span></div>
      {loading ? <div className="empty">جارٍ تحميل الإشعارات…</div> : items.length === 0 ? (
        <div className="empty"><span>مـ</span><h3>{admin ? "لا توجد إشعارات بعد" : "لا توجد إشعارات جديدة"}</h3><p>{admin ? "أنشئ أول إشعار، وسيظهر للمشتركين عند تفعيله." : "ستظهر هنا رسائل المالك المفعّلة للمشتركين."}</p></div>
      ) : (
        <div className="notification-list">
          {items.map(item => <NotificationCard key={item.id} item={item} admin={admin} onSave={save} onToggle={toggle} />)}
        </div>
      )}
    </section>
  );
}
