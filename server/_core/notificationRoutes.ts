import { Router, type Express, type Request, type Response, type NextFunction } from "express";

export type NotificationRole = "admin" | "member";
export type NotificationKind = "info" | "success" | "warning";

export interface NotificationIdentity {
  role: NotificationRole;
}

export interface SiteNotification {
  id: number;
  title: string;
  message: string;
  kind: NotificationKind;
  active: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface NotificationInput {
  title: string;
  message: string;
  kind: NotificationKind;
  active: boolean;
}

export interface NotificationPatch {
  title?: string;
  message?: string;
  kind?: NotificationKind;
  active?: boolean;
}

export interface NotificationStore {
  listAll(): Promise<SiteNotification[]>;
  listActive(): Promise<SiteNotification[]>;
  create(input: NotificationInput): Promise<SiteNotification>;
  update(id: number, patch: NotificationPatch): Promise<SiteNotification | null>;
}

export type IdentityResolver = (req: Request) => Promise<NotificationIdentity | null>;

const kinds = new Set<NotificationKind>(["info", "success", "warning"]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

function parseInput(value: unknown, partial: boolean): NotificationInput | NotificationPatch | null {
  if (!isRecord(value)) return null;
  const result: NotificationPatch = {};
  if ("title" in value) {
    if (typeof value.title !== "string" || !value.title.trim() || value.title.trim().length > 120) return null;
    result.title = value.title.trim();
  } else if (!partial) return null;
  if ("message" in value) {
    if (typeof value.message !== "string" || !value.message.trim() || value.message.trim().length > 3000) return null;
    result.message = value.message.trim();
  } else if (!partial) return null;
  if ("kind" in value) {
    if (typeof value.kind !== "string" || !kinds.has(value.kind as NotificationKind)) return null;
    result.kind = value.kind as NotificationKind;
  } else if (!partial) return null;
  if ("active" in value) {
    if (typeof value.active !== "boolean") return null;
    result.active = value.active;
  } else if (!partial) result.active = true;
  if (partial && Object.keys(result).length === 0) return null;
  return result;
}

function databaseFailure(res: Response, error: unknown) {
  console.error("Site notification request failed:", error instanceof Error ? error.message : "unknown error");
  res.status(500).json({ error: "تعذر تحميل الإشعارات أو حفظها حالياً. حاول مرة أخرى." });
}

export function createNotificationRouter(resolveIdentity: IdentityResolver, store: NotificationStore) {
  const router = Router();
  router.use(async (req: Request, res: Response, next: NextFunction) => {
    try {
      const identity = await resolveIdentity(req);
      if (!identity) {
        res.status(401).json({ error: "انتهت الجلسة أو يلزم تسجيل الدخول." });
        return;
      }
      res.locals.notificationIdentity = identity;
      next();
    } catch {
      res.status(401).json({ error: "انتهت الجلسة أو يلزم تسجيل الدخول." });
    }
  });

  router.get("/", async (_req, res) => {
    try {
      const identity = res.locals.notificationIdentity as NotificationIdentity;
      const notifications = identity.role === "admin" ? await store.listAll() : await store.listActive();
      res.json({ notifications, activeCount: notifications.filter(item => item.active).length });
    } catch (error) {
      databaseFailure(res, error);
    }
  });

  router.post("/", async (req, res) => {
    if ((res.locals.notificationIdentity as NotificationIdentity).role !== "admin") {
      res.status(403).json({ error: "إنشاء الإشعارات متاح للمالك فقط." });
      return;
    }
    const input = parseInput(req.body, false) as NotificationInput | null;
    if (!input) {
      res.status(400).json({ error: "أدخل عنواناً من 1 إلى 120 حرفاً ورسالة من 1 إلى 3000 حرف، واختر نوع الإشعار." });
      return;
    }
    try {
      res.status(201).json({ notification: await store.create(input) });
    } catch (error) {
      databaseFailure(res, error);
    }
  });

  router.patch("/:id", async (req, res) => {
    if ((res.locals.notificationIdentity as NotificationIdentity).role !== "admin") {
      res.status(403).json({ error: "تعديل الإشعارات متاح للمالك فقط." });
      return;
    }
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      res.status(400).json({ error: "معرّف الإشعار غير صالح." });
      return;
    }
    const patch = parseInput(req.body, true) as NotificationPatch | null;
    if (!patch) {
      res.status(400).json({ error: "لا توجد تعديلات صالحة، أو أن أحد الحقول غير صالح." });
      return;
    }
    try {
      const notification = await store.update(id, patch);
      if (!notification) {
        res.status(404).json({ error: "الإشعار غير موجود." });
        return;
      }
      res.json({ notification });
    } catch (error) {
      databaseFailure(res, error);
    }
  });

  return router;
}

export function mountNotificationRoutes(app: Express, resolveIdentity: IdentityResolver, store: NotificationStore) {
  app.use("/api/library/notifications", createNotificationRouter(resolveIdentity, store));
}
