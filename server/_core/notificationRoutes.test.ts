import express from "express";
import { afterEach, describe, expect, it } from "vitest";
import { mountNotificationRoutes, type NotificationInput, type NotificationPatch, type NotificationStore, type SiteNotification } from "./notificationRoutes";

const servers: Array<ReturnType<ReturnType<typeof express>['listen']>> = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve()))));
});

function createStore(): NotificationStore {
  let nextId = 3;
  const records: SiteNotification[] = [
    { id: 1, title: "متاح", message: "إعلان نشط", kind: "info", active: true, createdAt: new Date("2026-01-01"), updatedAt: new Date("2026-01-01") },
    { id: 2, title: "موقوف", message: "إعلان غير ظاهر", kind: "warning", active: false, createdAt: new Date("2026-01-02"), updatedAt: new Date("2026-01-02") },
  ];
  return {
    listAll: async () => records.map(record => ({ ...record })),
    listActive: async () => records.filter(record => record.active).map(record => ({ ...record })),
    create: async (input: NotificationInput) => {
      const record: SiteNotification = { id: nextId++, ...input, createdAt: new Date(), updatedAt: new Date() };
      records.push(record);
      return { ...record };
    },
    update: async (id: number, patch: NotificationPatch) => {
      const record = records.find(item => item.id === id);
      if (!record) return null;
      Object.assign(record, patch, { updatedAt: new Date() });
      return { ...record };
    },
  };
}

async function start(role: "admin" | "member") {
  const app = express();
  app.use(express.json());
  mountNotificationRoutes(app, async req => req.header("x-test-role") === role ? { role } : null, createStore());
  const server = app.listen(0);
  servers.push(server);
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test API failed to bind an ephemeral port.");
  return (path: string, method = "GET", body?: unknown) => fetch(`http://127.0.0.1:${address.port}/api/library/notifications${path}`, {
    method,
    headers: { "x-test-role": role, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("site notification routes", () => {
  it("restricts create and edit to the owner and only returns active notices to members", async () => {
    const member = await start("member");
    const memberListResponse = await member("");
    expect(memberListResponse.status).toBe(200);
    const memberList = await memberListResponse.json() as { notifications: SiteNotification[]; activeCount: number };
    expect(memberList.notifications.map(item => item.id)).toEqual([1]);
    expect(memberList.activeCount).toBe(1);

    expect((await member("", "POST", { title: "محاولة", message: "غير مسموح", kind: "info" })).status).toBe(403);
    expect((await member("/1", "PATCH", { active: false })).status).toBe(403);

    const admin = await start("admin");
    const created = await admin("", "POST", { title: "إعلان جديد", message: "رسالة للمشتركين", kind: "success", active: true });
    expect(created.status).toBe(201);
    const createdBody = await created.json() as { notification: SiteNotification };
    expect(createdBody.notification.title).toBe("إعلان جديد");
    const updated = await admin(`/${createdBody.notification.id}`, "PATCH", { active: false });
    expect(updated.status).toBe(200);
    expect((await admin(`/${createdBody.notification.id}`, "PATCH", { title: "عنوان محدث" })).status).toBe(200);

    const memberAfterOwnerEdit = await member("");
    const visible = await memberAfterOwnerEdit.json() as { notifications: SiteNotification[] };
    expect(visible.notifications.map(item => item.id)).toEqual([1]);
  });
});
