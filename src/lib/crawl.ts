import { db } from "@/db";
import { crawls, images } from "@/db/schema";
import { classify } from "@/lib/archive";
import { getListing } from "@/lib/upstream";
import { sql } from "drizzle-orm";

/**
 * Arşivde görsel arayan kademeli tarayıcı. Her çağrıda sınırlı sayıda klasör okunur;
 * NASA'nın 1-2 oturum isteğine uyulur (getListing kuyruğu), sonuçlar veritabanında birikir.
 */
const MAX_DEPTH = 8;
const MAX_DIRS_TOTAL = 5000;
const SKIP = /^(temp|dev|develop|lost\\+found|\\.snapshot|checksum|previous|current|quicklook)$/;

const g = globalThis as typeof globalThis & {
  __crawl?: { queue: string[]; done: Set<string>; total: number; running: boolean };
};
const state = (g.__crawl ??= { queue: [], done: new Set(), total: 0, running: false });

export async function seedQueue() {
  if (state.queue.length || state.total) return;
  const done = new Set((await db.select({ p: crawls.path }).from(crawls)).map((r) => r.p));
  state.done = done;
  state.total = done.size;
  const root = await getListing("", false);
  state.queue = root.entries.filter((e) => e.d && !SKIP.test(e.n)).map((e) => `${e.n}/`);
}

export async function crawl(budget: number) {
  if (state.running) return { busy: true };
  state.running = true;
  try {
    await seedQueue();
    let dirs = 0;
    let files = 0;
    let found = 0;
    const t0 = Date.now();
    while (dirs < budget && state.queue.length && state.total < MAX_DIRS_TOTAL && Date.now() - t0 < 100_000) {
      const dir = state.queue.shift()!;
      if (state.done.has(dir)) continue;
      let listing;
      try {
        listing = await getListing(dir, false);
      } catch {
        state.done.add(dir);
        state.total++;
        continue;
      }
      dirs++;
      state.done.add(dir);
      state.total++;
      const depth = dir.split("/").filter(Boolean).length;
      const rows: (typeof images.$inferInsert)[] = [];
      for (const e of listing.entries) {
        if (e.d) {
          if (depth < MAX_DEPTH && !SKIP.test(e.n)) state.queue.push(`${dir}${e.n}/`);
          continue;
        }
        files++;
        const k = classify(e.n);
        if (k === "image" || (k === "fits" && (e.b ?? 0) <= 30 * 1024 * 1024)) {
          rows.push({ path: dir + e.n, dir, size: e.b ?? 0, mtime: e.m, fits: k === "fits" ? 1 : 0 });
        }
      }
      if (rows.length) {
        found += rows.length;
        await db
          .insert(images)
          .values(rows)
          .onConflictDoNothing();
      }
      await db
        .insert(crawls)
        .values({ path: dir, dirs: 1, files, images: rows.length })
        .onConflictDoUpdate({ target: crawls.path, set: { files, images: rows.length, scannedAt: new Date() } });
    }
    const c = await db.execute<{ n: string }>(sql`select count(*) n from images`);
    const d = await db.execute<{ n: string }>(sql`select count(*) n from crawls`);
    return {
      busy: false,
      dirsRead: dirs,
      filesSeen: files,
      found,
      totalImages: Number(c.rows[0].n),
      totalDirs: Number(d.rows[0].n),
      more: state.queue.length > 0 && state.total < MAX_DIRS_TOTAL,
    };
  } finally {
    state.running = false;
  }
}
