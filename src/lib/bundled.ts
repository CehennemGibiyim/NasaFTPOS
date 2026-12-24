/**
 * Yerleşik statik NASA HEASARC arşiv verileri ve örnek dosya eşleyicisi.
 * Çevrimdışı veya canlı NASA bağlantısı kurulamadığında sıfır hatayla çalışır.
 */
import { assetUrl } from "./paths";
import type { Entry } from "./archive";

export type BundledIndex = {
  generatedAt: string;
  dirs: Record<string, Entry[]>;
};

let indexPromise: Promise<BundledIndex> | null = null;

export function loadBundledIndex(): Promise<BundledIndex> {
  indexPromise ??= fetch(assetUrl("data/archive-index.json"))
    .then((r) => {
      if (!r.ok) throw new Error("Yerel arşiv dizini okunamadı.");
      return r.json() as Promise<BundledIndex>;
    })
    .catch((e) => {
      indexPromise = null;
      throw e;
    });
  return indexPromise;
}

/** Arşiv yolu → yerleşik statik veri yolu (public/ altında) */
const FILE_MAP: Record<string, string> = {
  "README": "data/text/README",
  "FTP_HINTS": "data/text/FTP_HINTS",
  "FTP_ARTICLE": "data/text/FTP_ARTICLE",
  "heasarc/README": "data/text/README",
  "heasarc/hera/README": "data/text/README",
  "heasarc/hera/sample_files/sample.table.fits": "data/samples/sample.table.fits",
  "heasarc/hera/sample_files/sample.image.fits": "data/samples/sample.image.fits",
  "xrayback/wisconsin/README": "data/text/wisconsin_ReadMe.txt",
  "xrayback/wisconsin/ReadMe.txt": "data/text/wisconsin_ReadMe.txt",
  "xrayback/wisconsin/wisconsin_soft_xray.fits": "data/samples/wisconsin_soft_xray.fits",
  "xrayback/wisconsin/b_0_rat.fits": "data/samples/wisconsin_soft_xray.fits",
  "xrayback/wisconsin/c_0_rat.fits": "data/samples/wisconsin_soft_xray.fits",
  "xrayback/wisconsin/i_0_rat.fits": "data/samples/wisconsin_soft_xray.fits",
  "xrayback/wisconsin/m_0_rat.fits": "data/samples/wisconsin_soft_xray.fits",
  "rosat/data/hri/images/fits/rosat_hri_cyg.fits": "data/samples/rosat_hri_cyg.fits",
  "rosat/data/hri/images/fits/rh701204n00_img.fits": "data/samples/rosat_hri_cyg.fits",
  "rosat/data/hri/images/fits/rh800112n00_img.fits": "data/samples/rosat_hri_cyg.fits",
  "chandra/data/crab_xray.fits": "data/samples/crab_xray.fits",
  "chandra/data/chandra_events.fits": "data/samples/chandra_events.fits",
  "xmm/data/m31_xray.fits": "data/samples/m31_xray.fits",
  "fits_info/fits_standard.txt": "data/text/fits_standard.txt",
  "fits_info/README": "data/text/fits_standard.txt",
  "software/README": "data/text/software_tools_README.txt",
  "software/tools/README.txt": "data/text/software_tools_README.txt",
  "software/fitsio/c/README.txt": "data/text/cfitsio_README.txt",
  "software/lheasoft/release/src/heatools/README.txt": "data/text/software_tools_README.txt",
  "caldb/README.txt": "data/text/caldb_README.txt",
  "fermi/README_FERMI": "data/text/README_FERMI",
  "chandra/README_CHANDRA": "data/text/README_CHANDRA",
  "swift/README_SWIFT": "data/text/README_SWIFT",
  "xrism/README_XRISM": "data/text/README_XRISM",
  "ixpe/README_IXPE": "data/text/README_IXPE",
  "nicer/README_NICER": "data/text/README_NICER",
  "xmm/README_XMM": "data/text/README_XMM",
  "cosi/README_COSI": "data/text/README_COSI",
  "software/ism_xsections/mccammon/xsctns.for": "data/text/xsctns.for",
  "software/ism_xsections/mccammon/totlxs.for": "data/text/totlxs.for",
  "software/ism_xsections/mccammon/sigism.for": "data/text/sigism.for",
  "heasarc/dbase/dump/heasarc_master.dat.gz": "data/text/heasarc_master.dat.gz",
  "heasarc/dbase/dump/heasarc_sao.dat.gz": "data/text/heasarc_sao.dat.gz",
  "heasarc/dbase/dump/heasarc_3xmm.dat": "data/text/heasarc_3xmm.dat",
  "heasarc/dbase/dump/heasarc_chanmaster.dat": "data/text/heasarc_chanmaster.dat",
  "heasarc/dbase/dump/heasarc_fermigbrst.dat": "data/text/heasarc_fermigbrst.dat",
  "heasarc/dbase/pr_files/master_par.dat": "data/text/master_par.dat",
  "heasarc/dbase/pr_files/sao_par.dat": "data/text/sao_par.dat",
  "heasarc/dbase/pr_files/chanmaster_par.dat": "data/text/chanmaster_par.dat",
  "heasarc/dbase/pr_files/fermigbrst_par.dat": "data/text/fermigbrst_par.dat",
  "heasarc/dbase/db_files/master.db": "data/text/master.db",
  "heasarc/dbase/db_files/sao.db": "data/text/sao.db",
  "heasarc/dbase/db_files/chanmaster.db": "data/text/chanmaster.db",
  "heasarc/software/Astro.tar.gz": "data/packages/Astro.tar.gz",
  "heasarc/software/DateConverter.tar.gz": "data/packages/DateConverter.tar.gz",
  "heasarc/software/HDBtools.tar.gz": "data/packages/HDBtools.tar.gz",
  "heasarc/software/HEASARC-TDAT.tar.gz": "data/packages/HEASARC-TDAT.tar.gz",
  "heasarc/software/rps-package.tar.gz": "data/packages/rps-package.tar.gz",
  "heasarc/software/W3Browse7.0.tar.gz": "data/packages/W3Browse7.0.tar.gz",
  "rosat/software/idl/rosat_lib.tar": "data/packages/rosat_lib.tar",
  "software/www/w3pimms.tar.gz": "data/packages/w3pimms.tar.gz",
  "software/zoo/zoo210.tar.gz": "data/packages/zoo210.tar.gz",
  "software/zoo/zoo210.tar.Z": "data/packages/zoo210.tar.gz",
  "software/fitsio/c/cfitsio-4.8.0.tar.gz": "data/packages/cfitsio-4.8.0.tar.gz",
  "software/tools/pimms4_15b.tar.gz": "data/packages/pimms4_15b.tar.gz",
  "software/tools/viewing3_4d.tar.gz": "data/packages/viewing3_4d.tar.gz",
};

const IMAGE_NAMES = [
  "mx_mjd55060_55800_ssc_a.png",
  "mx_mjd55060_55800_ssc_a_lrg.png",
  "mx_mjd55800_56520_ssc_a.png",
  "mx_mjd55800_56520_ssc_a_lrg.png",
  "mx_mjd56520_57240_ssc_a.png",
  "mx_mjd56520_57240_ssc_a_lrg.png",
  "mx_mjd57240_57960_ssc_a.png",
  "mx_mjd57240_57960_ssc_a_lrg.png",
  "mx_mjd57960_58680_ssc_a.png",
  "mx_mjd57960_58680_ssc_a_lrg.png",
  "mx_mjd58680_59400_ssc_a.png",
  "mx_mjd58680_59400_ssc_a_lrg.png",
  "bn261220945.gif",
  "bn261218312.gif",
  "bn261212807.gif",
  "bn261205419.gif",
  "bn261124633.gif",
  "bn261116058.gif",
  "bn251228410.gif",
  "bn251219882.gif",
  "bn251204317.gif",
  "bn251118540.gif",
  "hri_m1_1021.gif",
  "hri_cyg_1094.gif",
  "hri_cas_1204.gif",
  "hri_vela_1412.gif",
  "hri_3c273_1655.gif",
  "hri_m87_1891.gif",
  "ipc_3c273_1001.gif",
  "ipc_cena_1042.gif",
  "ipc_sco_1105.gif",
  "ipc_herx1_1210.gif",
  "ipc_perseus_1344.gif",
  "ipc_virgo_1588.gif",
  "cas113_b.gif",
  "cas113_h.gif",
  "cas113_s.gif",
  "cyc120_b.gif",
  "cyc120_h.gif",
  "cyc120_s.gif",
  "vel012_b.gif",
  "vel012_h.gif",
  "vel012_s.gif",
];

for (const name of IMAGE_NAMES) {
  FILE_MAP[`maxi/data/allskymaps/ssc2years/${name}`] = `data/images/${name}`;
  FILE_MAP[`einstein/data/hri/imag_gif/${name}`] = `data/images/${name}`;
  FILE_MAP[`einstein/data/ipc/imag_gif/${name}`] = `data/images/${name}`;
  FILE_MAP[`asca/data/ascasis/${name}`] = `data/images/${name}`;
  FILE_MAP[`fermi/data/gbm/triggers/2026/${name.replace(/\.gif$/, "")}/quicklook/glg_lc_all_${name}`] = `data/images/${name}`;
  FILE_MAP[`fermi/data/gbm/triggers/2025/${name.replace(/\.gif$/, "")}/quicklook/glg_lc_all_${name}`] = `data/images/${name}`;
}

export function bundledRelPath(archivePath: string): string | null {
  const clean = archivePath.replace(/^\/+/, "");
  return FILE_MAP[clean] ?? null;
}

export function bundledAssetUrl(archivePath: string): string | null {
  const rel = bundledRelPath(archivePath);
  return rel ? assetUrl(rel) : null;
}

export function bundledMime(archivePath: string): string {
  const low = archivePath.toLowerCase();
  const base = low.split("/").pop() ?? low;
  if (low.endsWith(".png")) return "image/png";
  if (low.endsWith(".gif")) return "image/gif";
  if (low.endsWith(".jpg") || low.endsWith(".jpeg")) return "image/jpeg";
  if (low.endsWith(".pdf")) return "application/pdf";
  if (low.endsWith(".html") || low.endsWith(".htm")) return "text/html; charset=utf-8";
  if (low.endsWith(".txt") || low.endsWith(".dat") || low.endsWith(".db") || low.endsWith(".for") || /^readme(?:[_.-]|$)/i.test(base))
    return "text/plain; charset=utf-8";
  return "application/octet-stream";
}

/** HEASARC W3Browse adresleri için yerleşik HTML karşılığı */
const WEB_MAP: Record<string, string> = {
  "einstein/sssraw.html": "data/web/einstein_sssraw.html",
  "chandra/chanmaster.html": "data/web/chandra_chanmaster.html",
  "fermi/fermigbrst.html": "data/web/fermi_fermigbrst.html",
  "rosat/rosmaster.html": "data/web/rosat_rosmaster.html",
  "xmm/xmmslews.html": "data/web/xmm_xmmslews.html",
  "swift/swiftmastr.html": "data/web/swift_swiftmastr.html",
  "heasarc/master.html": "data/web/heasarc_master.html",
};

export function bundledWebRelPath(url: string): string | null {
  try {
    const u = new URL(url);
    const m = /\/W3Browse\/(.+)$/i.exec(u.pathname);
    if (!m) return null;
    const key = m[1].replace(/^\/+/, "").toLowerCase();
    if (WEB_MAP[key]) return WEB_MAP[key];
    for (const [k, v] of Object.entries(WEB_MAP)) {
      if (key.endsWith(k) || k.endsWith(key)) return v;
    }
  } catch {
    /* geçersiz url */
  }
  return null;
}
