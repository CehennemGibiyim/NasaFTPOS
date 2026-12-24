/**
 * Temiz bir ortamda `drizzle-kit push` çalıştırılmamış olsa bile uygulama açılsın diye
 * tablolar sunucu başlarken oluşturulur. Tanımlar src/db/schema.ts ile aynı tutulmalıdır.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { pool } = await import("@/db");
  try {
    await pool.query(`
      create table if not exists listings (
        path text primary key,
        entries jsonb not null,
        kinds jsonb not null,
        dir_count integer not null,
        file_count integer not null,
        total_bytes bigint not null,
        fetched_at timestamptz not null default now()
      );
      create table if not exists bookmarks (
        id serial primary key,
        desk_id text not null,
        path text not null,
        size bigint,
        created_at timestamptz not null default now()
      );
      create unique index if not exists bookmarks_desk_path on bookmarks (desk_id, path);
      create table if not exists visits (
        id serial primary key,
        desk_id text not null,
        path text not null,
        visited_at timestamptz not null default now()
      );
      create unique index if not exists visits_desk_path on visits (desk_id, path);
      create index if not exists visits_desk_time on visits (desk_id, visited_at);
      create table if not exists runs (
        id serial primary key,
        desk_id text not null,
        prog text not null,
        args jsonb not null,
        code integer not null,
        ms integer not null,
        created_at timestamptz not null default now()
      );
      create index if not exists runs_desk_time on runs (desk_id, created_at);
      create table if not exists images (
        path text primary key,
        dir text not null,
        size bigint not null,
        mtime text,
        fits integer not null default 0,
        found_at timestamptz not null default now()
      );
      create index if not exists images_dir on images (dir);
      create table if not exists crawls (
        path text primary key,
        dirs integer not null default 0,
        files integer not null default 0,
        images integer not null default 0,
        scanned_at timestamptz not null default now()
      );
    `);
  } catch (e) {
    console.error("Veritabanı tabloları hazırlanamadı:", e);
  }
}
