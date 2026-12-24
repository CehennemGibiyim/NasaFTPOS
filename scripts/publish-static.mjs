/**
 * Vite çıktısı olan dist/ klasörünü hem depo köküne (GitHub Pages: main / root)
 * hem de docs/ klasörüne (GitHub Pages: main / docs) statik web sayfası olarak kopyalar.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");

if (!fs.existsSync(dist)) {
  console.error("dist/ bulunamadı. Önce vite build çalıştırın.");
  process.exit(1);
}

// .nojekyll dosyası (alt çizgili HEASARC yollarının GitHub Pages'te silinmemesi için)
fs.writeFileSync(path.join(dist, ".nojekyll"), "");

const items = fs.readdirSync(dist);

function syncTo(targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const name of items) {
    const src = path.join(dist, name);
    const dst = path.join(targetDir, name);
    fs.rmSync(dst, { recursive: true, force: true });
    fs.cpSync(src, dst, { recursive: true });
  }
}

// 1. Depo köküne kopyala (Settings → Pages → Deploy from a branch → main → / (root))
syncTo(root);

// 2. docs/ klasörüne kopyala (Settings → Pages → Deploy from a branch → main → /docs)
const docsDir = path.join(root, "docs");
fs.rmSync(docsDir, { recursive: true, force: true });
syncTo(docsDir);

console.log("Statik site hazır: dist/, kök (index.html) ve docs/ güncellendi.");
