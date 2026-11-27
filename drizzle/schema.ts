import { int, index, mysqlEnum, mysqlTable, text, timestamp, varchar, longtext, boolean } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});
export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export const books = mysqlTable("books", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 255 }).notNull(),
  author: varchar("author", { length: 255 }).notNull().default(""),
  sourceText: longtext("sourceText").notNull(),
  summary: longtext("summary"),
  questions: longtext("questions"),
  translation: longtext("translation"),
  translationStatus: mysqlEnum("translationStatus", ["none", "processing", "ready", "failed"]).default("none").notNull(),
  translationProgress: int("translationProgress").default(0).notNull(),
  translationError: varchar("translationError", { length: 500 }),
  questionCount: int("questionCount").notNull().default(100),
  visibility: mysqlEnum("visibility", ["draft", "published", "hidden"]).notNull().default("draft"),
  status: mysqlEnum("status", ["pending", "processing", "ready", "failed"]).notNull().default("pending"),
  progress: int("progress").notNull().default(0),
  generationError: varchar("generationError", { length: 500 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});
export const accessCodes = mysqlTable("access_codes", {
  id: int("id").autoincrement().primaryKey(),
  codeHash: varchar("codeHash", { length: 64 }).notNull().unique(),
  label: varchar("label", { length: 120 }).notNull().default(""),
  expiresAt: timestamp("expiresAt").notNull(),
  active: boolean("active").notNull().default(true),
  lastUsedAt: timestamp("lastUsedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export const siteNotifications = mysqlTable("site_notifications", {
  id: int("id").autoincrement().primaryKey(),
  title: varchar("title", { length: 120 }).notNull(),
  message: text("message").notNull(),
  kind: mysqlEnum("kind", ["info", "success", "warning"]).default("info").notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, table => ({ activeCreatedIdx: index("site_notifications_active_created_idx").on(table.active, table.createdAt) }));
