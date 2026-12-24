import {
  bigint,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { Entry } from "@/lib/archive";

/** Arşivden okunan her dizinin önbelleği. Yalnızca kullanıcı açtıkça dolar. */
export const listings = pgTable("listings", {
  path: text("path").primaryKey(),
  entries: jsonb("entries").$type<Entry[]>().notNull(),
  kinds: jsonb("kinds").$type<Record<string, number>>().notNull(),
  dirCount: integer("dir_count").notNull(),
  fileCount: integer("file_count").notNull(),
  totalBytes: bigint("total_bytes", { mode: "number" }).notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: serial("id").primaryKey(),
    deskId: text("desk_id").notNull(),
    path: text("path").notNull(),
    size: bigint("size", { mode: "number" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("bookmarks_desk_path").on(t.deskId, t.path)],
);

export const visits = pgTable(
  "visits",
  {
    id: serial("id").primaryKey(),
    deskId: text("desk_id").notNull(),
    path: text("path").notNull(),
    visitedAt: timestamp("visited_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("visits_desk_path").on(t.deskId, t.path),
    index("visits_desk_time").on(t.deskId, t.visitedAt),
  ],
);

/** Tarayıcıda çalıştırılan programların geçmişi */
export const runs = pgTable(
  "runs",
  {
    id: serial("id").primaryKey(),
    deskId: text("desk_id").notNull(),
    prog: text("prog").notNull(),
    args: jsonb("args").$type<string[]>().notNull(),
    code: integer("code").notNull(),
    ms: integer("ms").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("runs_desk_time").on(t.deskId, t.createdAt)],
);

/** Arşiv taramasıyla bulunan görsel/FITS dosyaları (kademeli doldurulur) */
export const images = pgTable(
  "images",
  {
    path: text("path").primaryKey(),
    dir: text("dir").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    mtime: text("mtime"),
    fits: integer("fits").notNull().default(0),
    foundAt: timestamp("found_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("images_dir").on(t.dir)],
);

/** Taranan klasörler; sunucu yeniden başlasa da kaldığı yerden sürer */
export const crawls = pgTable("crawls", {
  path: text("path").primaryKey(),
  dirs: integer("dirs").notNull().default(0),
  files: integer("files").notNull().default(0),
  images: integer("images").notNull().default(0),
  scannedAt: timestamp("scanned_at", { withTimezone: true }).notNull().defaultNow(),
});
