/**
 * GitHub Pages alt yollarında (ör. /NasaFTPOS/), özel alan adlarında ve yerel geliştirmede
 * statik varlıkların (programs/, data/, wallpaper.jpg vb.) doğru adresini üretir.
 */
let cachedBase: string | null = null;

export function getBaseUrl(): string {
  if (cachedBase) return cachedBase;
  if (typeof document === "undefined" || typeof window === "undefined") return "./";

  // Üretim derlemesinde script ./assets/index-*.js biçimindedir; taban klasörü kesin verir.
  const scripts = document.querySelectorAll<HTMLScriptElement>("script[src]");
  for (const s of scripts) {
    const src = s.src;
    if (!src) continue;
    const idx = src.indexOf("/assets/");
    if (idx >= 0) {
      cachedBase = src.slice(0, idx + 1);
      return cachedBase;
    }
  }

  // Geliştirme sunucusu veya doğrudan statik sunum
  const loc = new URL(window.location.href);
  loc.hash = "";
  loc.search = "";
  if (!loc.pathname.endsWith("/")) {
    loc.pathname = loc.pathname.replace(/[^/]*$/, "");
  }
  cachedBase = loc.href;
  return cachedBase;
}

export function assetUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, "");
  try {
    return new URL(clean, getBaseUrl()).href;
  } catch {
    return `./${clean}`;
  }
}
