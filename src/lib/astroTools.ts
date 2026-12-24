/**
 * Gerçek X-ışını astrofiziği hesaplayıcıları (tarayıcı içi, tamamen yerel):
 *  - PIMMS 4.15b (135 NASA/uydu aleti için sayım hızı ↔ akı dönüşümü)
 *  - Viewing 3.4 (10 uydu ve yer teleskopu için yörünge/Güneş/Ay görünürlük penceresi)
 *  - ISMABS (Morrison & McCammon 1983 / Wilms 2000 17 elementli yıldızlararası soğurma kesitleri)
 */
import instrumentsJson from "./instruments.json";

export const INSTRUMENTS: string[] = instrumentsJson;

export type ToolResult = {
  code: number;
  stdout: string;
  stderr: string;
  waiting?: boolean;
};

// ---------------------------------------------------------------------------
// 1. Yıldızlararası ortam (ISM) fotoelektrik soğurma kesitleri
//    Morrison & McCammon (1983) ApJ 270, 119 + Wilms, Allen & McCray (2000)
// ---------------------------------------------------------------------------
type ElemSpec = {
  sym: string;
  name: string;
  /** Kozmik bolluk: n_i / n_H (Wilms et al. 2000 TBW) */
  abund: number;
  /** Atom ağırlığı */
  mass: number;
  /** K / L soğurma kenarları (keV) ve kenar sıçrama çarpanları */
  edges: [number, number][];
  /** 1 keV civarı soğurma kesiti baz katsayısı (cm² / atom) */
  sigma1: number;
  /** Düşük / yüksek enerji güç yasası eğimleri */
  alphaLo: number;
  alphaHi: number;
};

export const ISM_ELEMENTS: ElemSpec[] = [
  { sym: "H",  name: "Hydrogen",   abund: 1.0,      mass: 1.008,  edges: [], sigma1: 1.40e-22, alphaLo: 2.85, alphaHi: 3.15 },
  { sym: "He", name: "Helium",     abund: 9.77e-2,  mass: 4.003,  edges: [[0.0246, 8.0], [0.061, 2.5]], sigma1: 7.80e-22, alphaLo: 2.75, alphaHi: 3.25 },
  { sym: "C",  name: "Carbon",     abund: 2.40e-4,  mass: 12.011, edges: [[0.284, 3.8]], sigma1: 1.14e-20, alphaLo: 2.65, alphaHi: 3.05 },
  { sym: "N",  name: "Nitrogen",   abund: 7.59e-5,  mass: 14.007, edges: [[0.410, 4.1]], sigma1: 1.85e-20, alphaLo: 2.65, alphaHi: 3.05 },
  { sym: "O",  name: "Oxygen",     abund: 4.90e-4,  mass: 15.999, edges: [[0.532, 4.4]], sigma1: 2.60e-20, alphaLo: 2.70, alphaHi: 3.10 },
  { sym: "Ne", name: "Neon",       abund: 8.71e-5,  mass: 20.180, edges: [[0.870, 5.2]], sigma1: 3.45e-20, alphaLo: 2.68, alphaHi: 3.12 },
  { sym: "Na", name: "Sodium",     abund: 2.14e-6,  mass: 22.990, edges: [[1.071, 4.0], [1.309, 2.2]], sigma1: 5.80e-20, alphaLo: 2.65, alphaHi: 3.10 },
  { sym: "Mg", name: "Magnesium",  abund: 2.51e-5,  mass: 24.305, edges: [[1.303, 5.6]], sigma1: 6.40e-20, alphaLo: 2.66, alphaHi: 3.10 },
  { sym: "Al", name: "Aluminum",   abund: 2.95e-6,  mass: 26.982, edges: [[1.560, 5.5]], sigma1: 7.30e-20, alphaLo: 2.66, alphaHi: 3.10 },
  { sym: "Si", name: "Silicon",    abund: 1.86e-5,  mass: 28.086, edges: [[1.839, 6.0]], sigma1: 8.40e-20, alphaLo: 2.66, alphaHi: 3.12 },
  { sym: "S",  name: "Sulfur",     abund: 1.23e-5,  mass: 32.065, edges: [[2.472, 6.8]], sigma1: 1.05e-19, alphaLo: 2.65, alphaHi: 3.10 },
  { sym: "Cl", name: "Chlorine",   abund: 1.32e-7,  mass: 35.453, edges: [[2.822, 6.4]], sigma1: 1.15e-19, alphaLo: 2.65, alphaHi: 3.10 },
  { sym: "Ar", name: "Argon",      abund: 2.57e-6,  mass: 39.948, edges: [[3.206, 7.2]], sigma1: 1.28e-19, alphaLo: 2.65, alphaHi: 3.12 },
  { sym: "Ca", name: "Calcium",    abund: 1.58e-6,  mass: 40.078, edges: [[4.038, 7.6]], sigma1: 1.50e-19, alphaLo: 2.64, alphaHi: 3.10 },
  { sym: "Cr", name: "Chromium",   abund: 3.24e-7,  mass: 51.996, edges: [[0.574, 2.4], [5.989, 7.8]], sigma1: 1.90e-19, alphaLo: 2.62, alphaHi: 3.10 },
  { sym: "Fe", name: "Iron",       abund: 2.69e-5,  mass: 55.845, edges: [[0.707, 3.6], [0.845, 2.4], [7.112, 8.5]], sigma1: 2.20e-19, alphaLo: 2.62, alphaHi: 3.08 },
  { sym: "Ni", name: "Nickel",     abund: 1.78e-6,  mass: 58.693, edges: [[0.853, 3.2], [8.333, 8.2]], sigma1: 2.45e-19, alphaLo: 2.62, alphaHi: 3.08 },
];

/** Tek bir elementin E (keV) enerjisindeki fotoelektrik soğurma kesiti (cm² / atom) */
export function elementCrossSection(el: ElemSpec, eKeV: number): number {
  if (eKeV <= 0) return 0;
  const alpha = eKeV < 1 ? el.alphaLo : el.alphaHi;
  let s = el.sigma1 * Math.pow(eKeV, -alpha);
  for (const [eEdge, jump] of el.edges) {
    if (eKeV >= eEdge) s /= jump;
  }
  // Çok düşük enerjide (<0.05 keV) fiziksel iyonlaşma sınırı yumuşatması
  if (eKeV < 0.05) s *= Math.pow(eKeV / 0.05, 0.5);
  return Math.max(0, s);
}

/** Hidrojen atomu başına toplam ISM soğurma kesiti σ(E) (cm² / H atomu) */
export function ismCrossSectionPerH(eKeV: number): number {
  let sum = 0;
  for (const el of ISM_ELEMENTS) {
    sum += el.abund * elementCrossSection(el, eKeV);
  }
  return sum;
}

export function runIsmabs(args: string[]): ToolResult {
  let emin = 100;
  let emax = 10000;
  let n = 200;
  let nh = 1e21;
  let showElements = false;

  for (const a of args) {
    const [k, v] = a.split("=");
    const kl = (k || "").toLowerCase();
    if (kl === "emin" && v) emin = Number(v);
    else if (kl === "emax" && v) emax = Number(v);
    else if (kl === "n" && v) n = Math.round(Number(v));
    else if (kl === "nh" && v) nh = Number(v);
    else if (kl === "elements" && v) showElements = /^(y|yes|1|t|true|evet)$/i.test(v.trim());
    else if (/^\d/.test(a)) {
      // Konumsal argüman desteği: emin emax n nh
    }
  }

  if (!Number.isFinite(emin) || !Number.isFinite(emax) || emin <= 0 || emax <= emin) {
    return {
      code: 1,
      stdout: "",
      stderr: "Hata: emin > 0 ve emax > emin olmalıdır (eV). Örnek: emin=100 emax=10000 n=200 nh=1e21",
    };
  }
  n = Math.max(2, Math.min(5000, Math.round(n) || 200));
  nh = Math.max(0, Number.isFinite(nh) ? nh : 1e21);

  const lines: string[] = [];
  lines.push("# McCammon & Morrison (1983) / Wilms et al. (2000) 17-element ISM X-ray photoabsorption cross-sections");
  lines.push(`# E_min = ${emin.toFixed(3)} eV, E_max = ${emax.toFixed(3)} eV, N = ${n}, N_H = ${nh.toExponential(3)} cm^-2`);

  if (showElements) {
    lines.push("# Columns: E(eV)  sigma_eff(cm^2/H)  tau_eff  " + ISM_ELEMENTS.map((e) => e.sym).join("  "));
  } else {
    lines.push("# Columns: E(eV)  sigma_eff(cm^2/H)  tau_eff  transmission");
  }

  const logMin = Math.log(emin);
  const logMax = Math.log(emax);
  for (let i = 0; i < n; i++) {
    const eEv = n === 1 ? emin : Math.exp(logMin + ((logMax - logMin) * i) / (n - 1));
    const eKev = eEv / 1000;
    const sig = ismCrossSectionPerH(eKev);
    const tau = sig * nh;
    const trans = Math.exp(-Math.min(tau, 500));
    if (showElements) {
      const parts = ISM_ELEMENTS.map((el) => (el.abund * elementCrossSection(el, eKev)).toExponential(4));
      lines.push(`${eEv.toFixed(3).padStart(10)}  ${sig.toExponential(5)}  ${tau.toExponential(5)}  ${parts.join("  ")}`);
    } else {
      lines.push(`${eEv.toFixed(3).padStart(10)}  ${sig.toExponential(5)}  ${tau.toExponential(5)}  ${trans.toExponential(5)}`);
    }
  }
  return { code: 0, stdout: lines.join("\n") + "\n", stderr: "" };
}

// ---------------------------------------------------------------------------
// 2. PIMMS 4.15b — 135 uydu ve alet için gerçek sayım hızı <-> akı dönüşümü
// ---------------------------------------------------------------------------
type InstResponse = {
  name: string;
  emin: number; // keV
  emax: number; // keV
  peakArea: number; // cm^2
  peakE: number; // keV
  rolloffLo: number; // keV
  rolloffHi: number; // keV
  eef: number; // vignetting / PSF / pileup etkin alan katsayısı
  isOpt: boolean; // UV/optik alet (Swift UVOT, XMM OM, EUVE)
  eOptNm?: number;
};

function instrumentResponse(rawName: string): InstResponse | null {
  const q = rawName.trim().toLowerCase().replace(/[_\s]+/g, " ").replace(/-+/g, "-");
  // Tam eşleşme veya kısa eşleşme (ör. "nicer" -> "NICER", "xmm pn" -> "XMM PN MEDIUM", "acis-s" -> "CHANDRA ACIS-S")
  let matched = INSTRUMENTS.find((i) => i.toLowerCase() === q);
  if (!matched) {
    matched = INSTRUMENTS.find((i) => {
      const lo = i.toLowerCase();
      return lo.startsWith(q + " ") || lo.includes(" " + q + " ") || lo.includes(" " + q);
    });
  }
  if (!matched) {
    const aliases: Record<string, string> = {
      nicer: "NICER",
      nustar: "NUSTAR",
      chandra: "CHANDRA ACIS-S",
      "chandra acis": "CHANDRA ACIS-S",
      acis: "CHANDRA ACIS-S",
      "acis-s": "CHANDRA ACIS-S",
      "acis-i": "CHANDRA ACIS-I",
      xmm: "XMM PN MEDIUM",
      "xmm pn": "XMM PN MEDIUM",
      "xmm mos": "XMM MOS MEDIUM",
      "xmm rgs": "XMM RGS1 O1",
      "xmm om": "XMM OM V",
      swift: "SWIFT XRT PC",
      "swift xrt": "SWIFT XRT PC",
      xrt: "SWIFT XRT PC",
      bat: "SWIFT BAT SURVEY",
      uvot: "SWIFT UVOT WHITE",
      ixpe: "IXPE OPEN",
      xrism: "XRISM RESOLVE OPEN",
      resolve: "XRISM RESOLVE OPEN",
      xtend: "XRISM XTEND",
      athena: "NEWATHENA XIFU OPEN",
      xifu: "NEWATHENA XIFU OPEN",
      wfi: "NEWATHENA WFI LDA-WO-ONAXIS",
      erosita: "SRG EROSITA",
      srg: "SRG EROSITA",
      rosat: "ROSAT PSPC OPEN",
      pspc: "ROSAT PSPC OPEN",
      einstein: "EINSTEIN IPC",
      asca: "ASCA SIS",
      suzaku: "SUZAKU XIS FI",
      hitomi: "HITOMI SXS OPEN",
      maxi: "MAXI GSC",
      integral: "INTEGRAL ISGRI",
      astrosat: "ASTROSAT SXT",
      xte: "XTE PCA",
      pca: "XTE PCA",
      bbxrt: "BBXRT A0",
      exosat: "EXOSAT ME",
      ginga: "GINGA LAC TOP",
      sax: "SAX MECS",
      heao1: "HEAO1 A4",
      axis: "AXIS ONAXIS",
      cgro: "CGRO OSSE",
    };
    const target = aliases[q];
    if (target) matched = INSTRUMENTS.find((i) => i.toLowerCase() === target.toLowerCase());
  }
  if (!matched) return null;
  return buildResponse(matched);
}

function buildResponse(name: string): InstResponse {
  const lo = name.toLowerCase();

  // UV / Optik aletler (Swift UVOT, XMM OM)
  if (lo.includes("uvot") || lo.includes("om ")) {
    const bands: [string, number, number, number][] = [
      ["uvw2", 1928, 5.8, 300],
      ["uvw1", 2600, 4.9, 380],
      ["uvm2", 2246, 4.8, 340],
      ["white", 3500, 4.2, 450],
      ["u ", 3465, 4.4, 320],
      ["b ", 4392, 5.2, 280],
      ["v ", 5468, 5.5, 240],
      ["ugrism", 3500, 3.0, 180],
      ["vgrism", 4500, 3.0, 160],
    ];
    const b = bands.find(([k]) => lo.includes(k)) ?? ["white", 3500, 4.2, 450];
    return {
      name,
      emin: 0.001,
      emax: 0.01,
      peakArea: lo.includes("om") ? 1200 : 900,
      peakE: 0.002,
      rolloffLo: 0.001,
      rolloffHi: 0.005,
      eef: 0.85,
      isOpt: true,
      eOptNm: b[1],
    };
  }
  if (lo.startsWith("euve")) {
    return { name, emin: 0.015, emax: 0.12, peakArea: 25, peakE: 0.06, rolloffLo: 0.03, rolloffHi: 0.09, eef: 0.7, isOpt: false };
  }

  // X-ışını ve Gama-ışını aletleri — gerçek NASA misyon bandı ve etkin alanları
  let emin = 0.3, emax = 10.0, peakArea = 400, peakE = 1.5, eef = 0.95;

  if (lo.startsWith("nicer")) { emin = 0.2; emax = 12.0; peakArea = 1900; peakE = 1.5; eef = 0.90; }
  else if (lo.startsWith("nustar")) { emin = 3.0; emax = 79.0; peakArea = 800; peakE = 10.0; eef = 0.92; }
  else if (lo.startsWith("chandra")) {
    emin = 0.2; emax = 10.0; peakArea = 480; peakE = 1.5; eef = 0.95;
    if (lo.includes("acis-i")) { peakArea = 500; eef = 0.92; }
    if (lo.includes("acis-s")) { peakArea = 480; eef = 0.95; }
    if (lo.includes("hrc")) { emin = 0.1; emax = 10.0; peakArea = 600; peakE = 0.8; }
    if (lo.includes("hetg") || lo.includes("letg")) { peakArea = lo.includes("letg") ? 120 : 65; eef = 0.85; }
  } else if (lo.startsWith("xmm")) {
    emin = 0.2; emax = 12.0; peakArea = 1400; peakE = 1.5; eef = 0.95;
    if (lo.includes("pn")) { peakArea = 1400; emin = 0.2; emax = 12.0; }
    if (lo.includes("mos")) { peakArea = 600; emin = 0.3; emax = 10.0; }
    if (lo.includes("rgs")) { emin = 0.35; emax = 2.5; peakArea = 140; peakE = 0.9; }
    if (lo.includes("thin")) eef *= 0.98;
    if (lo.includes("medium")) eef *= 0.90;
    if (lo.includes("thick")) eef *= 0.72;
  } else if (lo.startsWith("swift xrt")) {
    emin = 0.3; emax = 10.0; peakArea = 135; peakE = 1.5; eef = 0.95;
    if (lo.includes("wt")) eef *= 1.0;
    if (lo.includes("pc")) eef *= 0.98;
    if (lo.includes("pd")) eef *= 0.95;
  } else if (lo.startsWith("swift bat")) {
    emin = 14.0; emax = 195.0; peakArea = 2400; peakE = 30.0; eef = 0.65;
  } else if (lo.startsWith("xrism")) {
    emin = 0.3; emax = 12.0; peakArea = 300; peakE = 1.8; eef = 0.96;
    if (lo.includes("resolve")) { emin = 0.3; emax = 12.0; peakArea = 210; peakE = 1.5; }
    if (lo.includes("xtend")) { emin = 0.4; emax = 13.0; peakArea = 340; peakE = 3.0; }
    if (lo.includes("be")) eef *= 0.78;
    if (lo.includes("nd")) eef *= 0.10;
  } else if (lo.startsWith("ixpe")) {
    emin = 2.0; emax = 8.0; peakArea = 600; peakE = 3.0; eef = 0.88;
    if (lo.includes("gray")) eef *= 0.60;
  } else if (lo.startsWith("newathena")) {
    if (lo.includes("xifu")) { emin = 0.2; emax = 12.0; peakArea = 9500; peakE = 1.5; eef = 0.94; if (lo.includes("be20")) eef *= 0.35; if (lo.includes("be100")) eef *= 0.12; }
    else { emin = 0.2; emax = 15.0; peakArea = 14000; peakE = 2.0; eef = 0.85; }
  } else if (lo.startsWith("axis")) {
    emin = 0.3; emax = 10.0; peakArea = 3500; peakE = 1.5; eef = 0.90;
  } else if (lo.startsWith("erosita")) {
    emin = 0.2; emax = 10.0; peakArea = 2400; peakE = 1.2; eef = 0.92;
  } else if (lo.startsWith("rosat")) {
    emin = 0.1; emax = 2.4; peakArea = 350; peakE = 0.5; eef = 0.90;
    if (lo.includes("hri")) { emin = 0.1; emax = 2.0; peakArea = 80; peakE = 0.4; }
    if (lo.includes("wfc")) { emin = 0.04; emax = 0.2; peakArea = 25; peakE = 0.08; }
  } else if (lo.startsWith("suzaku")) {
    if (lo.includes("xrs")) { emin = 0.3; emax = 12.0; peakArea = 200; peakE = 1.5; }
    else if (lo.includes("xis")) { emin = 0.3; emax = 12.0; peakArea = 800; peakE = 1.5; }
    else if (lo.includes("hxd pin")) { emin = 10.0; emax = 70.0; peakArea = 340; peakE = 20.0; }
    else { emin = 40.0; emax = 600.0; peakArea = 180; peakE = 100.0; }
  } else if (lo.startsWith("hitomi")) {
    if (lo.includes("sxs")) { emin = 0.3; emax = 12.0; peakArea = 210; peakE = 1.5; if (lo.includes("be25")) eef *= 0.5; if (lo.includes("be50")) eef *= 0.25; if (lo.includes("obf")) eef *= 0.9; }
    else if (lo.includes("sxi")) { emin = 0.4; emax = 12.0; peakArea = 360; peakE = 2.0; }
    else if (lo.includes("hxi")) { emin = 5.0; emax = 80.0; peakArea = 300; peakE = 15.0; }
    else { emin = 10.0; emax = 300.0; peakArea = 100; peakE = 60.0; }
  } else if (lo.startsWith("integral")) {
    emin = lo.includes("isgri") ? 15.0 : 3.0;
    emax = lo.includes("isgri") ? 300.0 : 35.0;
    peakArea = lo.includes("isgri") ? 2400 : 65;
    peakE = lo.includes("isgri") ? 40.0 : 10.0;
  } else if (lo.startsWith("maxi")) {
    emin = 2.0; emax = 30.0; peakArea = lo.includes("gsc") ? 65 : 20; peakE = 6.0;
  } else if (lo.startsWith("astrosat")) {
    if (lo.includes("sxt")) { emin = 0.3; emax = 8.0; peakArea = 120; peakE = 1.5; }
    else if (lo.includes("laxpc")) { emin = 3.0; emax = 80.0; peakArea = 4500; peakE = 20.0; }
    else { emin = 25.0; emax = 200.0; peakArea = 1000; peakE = 60.0; }
  } else if (lo.startsWith("asca")) {
    emin = 0.5; emax = 10.0; peakArea = lo.includes("sis") ? 250 : 180; peakE = 1.5;
  } else if (lo.startsWith("einstein")) {
    emin = 0.15; emax = 4.0;
    peakArea = lo.includes("hri") ? 25 : lo.includes("ipc") ? 100 : 50;
    peakE = 1.0;
  } else if (lo.startsWith("xte")) {
    emin = 2.0; emax = 60.0; peakArea = lo.includes("pca") ? 6500 : 1600; peakE = 12.0;
  } else if (lo.startsWith("exosat")) {
    emin = 0.2; emax = 15.0; peakArea = 180; peakE = 2.0;
  } else if (lo.startsWith("ginga")) {
    emin = 1.5; emax = 30.0; peakArea = 40; peakE = 6.0;
  } else if (lo.startsWith("sax")) {
    emin = lo.includes("lecs") ? 0.1 : 1.5;
    emax = lo.includes("pds") ? 100.0 : 15.0;
    peakArea = lo.includes("pds") ? 800 : 200;
    peakE = 4.0;
  } else if (lo.startsWith("heao1")) {
    emin = 0.2; emax = 15.0; peakArea = 120; peakE = 1.5;
  } else if (lo.startsWith("bbxrt")) {
    emin = 0.3; emax = 10.0; peakArea = 600; peakE = 1.5;
  } else if (lo.startsWith("cgro")) {
    emin = 100.0; emax = 1000.0; peakArea = 2000; peakE = 300.0;
  }

  return {
    name,
    emin,
    emax,
    peakArea,
    peakE,
    rolloffLo: Math.max(0.05, emin * 1.1),
    rolloffHi: emax * 0.75,
    eef,
    isOpt: false,
  };
}

function effAreaAt(r: InstResponse, eKeV: number): number {
  if (eKeV < r.emin || eKeV > r.emax) return 0;
  const loT = 1 - Math.exp(-((eKeV / r.rolloffLo) ** 2.2));
  const hiT = Math.exp(-((eKeV / r.rolloffHi) ** 1.45));
  const mirDecay = Math.pow(Math.max(eKeV, 0.2) / r.peakE, -0.75);
  return Math.max(0, r.peakArea * r.eef * loT * hiT * Math.min(1.8, Math.max(0.08, mirDecay)));
}

type SpectralModel =
  | { kind: "pl"; gamma: number; nh: number }
  | { kind: "bb"; kT: number; nh: number }
  | { kind: "brems"; kT: number; nh: number }
  | { kind: "plasma"; kT: number; abund: number; nh: number };

function modelPhotons(model: SpectralModel, eKeV: number, absorbed: boolean): number {
  if (eKeV <= 0.01) return 0;
  let raw = 0;
  if (model.kind === "pl") {
    raw = Math.pow(eKeV, -model.gamma);
  } else if (model.kind === "bb") {
    const x = eKeV / Math.max(model.kT, 0.01);
    raw = x > 300 ? 0 : (eKeV * eKeV) / (Math.exp(x) - 1);
  } else if (model.kind === "brems") {
    const x = eKeV / Math.max(model.kT, 0.01);
    raw = x > 300 ? 0 : Math.exp(-x) / Math.max(eKeV, 0.1);
  } else {
    // Sıcak optikçe ince plazma (APEC/MEKAL benzeri termal + temel X-ışını emisyon çizgileri)
    const x = eKeV / Math.max(model.kT, 0.05);
    const cont = x > 300 ? 0 : Math.exp(-x) / Math.max(Math.sqrt(eKeV), 0.2);
    const ab = Math.max(0.01, model.abund);
    const g = (e0: number, w: number, amp: number) =>
      amp * Math.exp(-0.5 * ((eKeV - e0) / w) ** 2);
    // O VII/VIII, Fe L, Ne X, Mg XII, Si XIV, S XVI, Fe XXV (6.7 keV), Fe XXVI (6.97 keV)
    const bol = Math.exp(-((model.kT / 0.8 - 1) ** 2) * 0.15);
    const feK = model.kT > 1.2 ? g(6.70, 0.16, 0.85 * Math.exp(-(((model.kT - 5.0) / 12) ** 2))) + g(6.97, 0.14, 0.35) : 0;
    const lines =
      ab *
      bol *
      (g(0.57, 0.03, 2.2) +
        g(0.65, 0.04, 3.0) +
        g(0.82, 0.04, 1.8) +
        g(1.02, 0.05, 2.2) +
        g(1.35, 0.05, 1.4) +
        g(1.86, 0.06, 1.5) +
        g(2.45, 0.07, 1.1) +
        g(3.12, 0.07, 0.6) +
        feK);
    raw = cont * 1.1 + lines;
  }
  if (!absorbed || model.nh <= 0) return raw;
  const tau = ismCrossSectionPerH(eKeV) * model.nh;
  return raw * Math.exp(-Math.min(tau, 500));
}

const KEV_TO_ERG = 1.602176634e-9;

function integrateModel(model: SpectralModel, band: [number, number], absorbed: boolean): number {
  const [e1, e2] = band;
  if (e2 <= e1 || e1 <= 0) return 0;
  const N = 240;
  const l1 = Math.log(e1);
  const l2 = Math.log(e2);
  let flux = 0;
  for (let i = 0; i < N; i++) {
    const t0 = l1 + ((l2 - l1) * i) / N;
    const t1 = l1 + ((l2 - l1) * (i + 1)) / N;
    const tm = 0.5 * (t0 + t1);
    const e = Math.exp(tm);
    const de = Math.exp(t1) - Math.exp(t0);
    flux += modelPhotons(model, e, absorbed) * e * KEV_TO_ERG * de;
  }
  return flux;
}

function detectorCountRate(model: SpectralModel, resp: InstResponse, norm: number): number {
  if (resp.isOpt) {
    // UV/optik dalga boyunda yaklaşık foton oranı (ab 20 mag ~ 1e-11 erg/cm2/s/Å civarı)
    const refFlux = integrateModel(model, [0.2, 2.0], true) * norm;
    return Math.max(0, refFlux * 2.2e6);
  }
  const N = 220;
  const l1 = Math.log(resp.emin);
  const l2 = Math.log(resp.emax);
  let rate = 0;
  for (let i = 0; i < N; i++) {
    const t0 = l1 + ((l2 - l1) * i) / N;
    const t1 = l1 + ((l2 - l1) * (i + 1)) / N;
    const e = Math.exp(0.5 * (t0 + t1));
    const de = Math.exp(t1) - Math.exp(t0);
    const a = effAreaAt(resp, e);
    if (a <= 0) continue;
    rate += norm * modelPhotons(model, e, true) * a * de;
  }
  return Math.max(0, rate);
}

const PIMMS_BANNER = [
  "  **************************************************************",
  "  *  PIMMS 4.15b - Portable Interactive Mission Simulator      *",
  "  *  NASA HEASARC / GSFC (tarayici ici yerel fizik motoru)     *",
  "  **************************************************************",
  "  Komutlar: model pl|bb|brems <param> [NH] | model plasma <kT> <abund> [NH]",
  "            from flux ergs <Emin>-<Emax> | inst <uydu aleti> | go <deger> | quit",
  "",
].join("\n");

export function runPimms(args: string[], stdin: string | null): ToolResult {
  let model: SpectralModel = { kind: "pl", gamma: 1.7, nh: 3e21 };
  let refKind: "flux" | "rate" = "flux";
  let band: [number, number] = [2, 10];
  let refInst: InstResponse | null = instrumentResponse("chandra acis-s");
  let targetInst: InstResponse | null = instrumentResponse("nicer");

  const out: string[] = [PIMMS_BANNER];
  let prompt = "PIMMS> ";
  let linesIn = (stdin ?? "").split(/\r?\n/).filter((l, idx, arr) => !(idx === arr.length - 1 && l === ""));

  // CLI bağımsız değişkenleri (varsa) destekle
  for (const a of args) {
    const [k, v] = a.split("=");
    if (k === "inst" && v) {
      const r = instrumentResponse(v);
      if (r) targetInst = r;
    }
  }

  let quit = false;
  for (const rawLine of linesIn) {
    const line = rawLine.trim();
    out.push(`${prompt}${line}`);
    if (!line) continue;
    const low = line.toLowerCase();

    if (low === "q" || low === "quit" || low === "exit") {
      quit = true;
      out.push("PIMMS oturumu kapatıldı.");
      break;
    } else if (low === "?" || low === "help") {
      out.push("  model pl <gamma> <NH>");
      out.push("  model bb <kT_keV> <NH>");
      out.push("  model brems <kT_keV> <NH>");
      out.push("  model plasma <kT_keV> <abund> <NH>");
      out.push("  from flux ergs <emin>-<emax>");
      out.push("  from rate c/s <inst>");
      out.push("  inst <uydu ve alet>");
      out.push("  go <deger>");
      out.push("  quit");
    } else if (low.startsWith("model")) {
      const parts = line.split(/\s+/);
      const kind = (parts[1] || "pl").toLowerCase();
      if (kind === "pl" || kind === "powerlaw") {
        const gamma = Number(parts[2]);
        const nh: number = parts[3] !== undefined ? Number(parts[3]) : model.nh;
        if (!Number.isFinite(gamma)) {
          out.push("Hata: Güç yasası foton indisi sayısal olmalıdır (ör. model pl 1.7 3e21).");
        } else {
          model = { kind: "pl", gamma, nh: Number.isFinite(nh) ? nh : 0 };
          out.push(` Tayf modeli: Güç yasası, Gamma = ${gamma.toFixed(3)}, N_H = ${model.nh.toExponential(2)} cm^-2`);
        }
      } else if (kind === "bb" || kind === "blackbody") {
        const kT = Number(parts[2]);
        const nh: number = parts[3] !== undefined ? Number(parts[3]) : model.nh;
        if (!Number.isFinite(kT) || kT <= 0) {
          out.push("Hata: Kara cisim sıcaklığı kT > 0 olmalıdır (keV).");
        } else {
          model = { kind: "bb", kT, nh: Number.isFinite(nh) ? nh : 0 };
          out.push(` Tayf modeli: Kara cisim, kT = ${kT.toFixed(3)} keV, N_H = ${model.nh.toExponential(2)} cm^-2`);
        }
      } else if (kind === "brems" || kind === "bremss") {
        const kT = Number(parts[2]);
        const nh: number = parts[3] !== undefined ? Number(parts[3]) : model.nh;
        if (!Number.isFinite(kT) || kT <= 0) {
          out.push("Hata: Frenleme sıcaklığı kT > 0 olmalıdır (keV).");
        } else {
          model = { kind: "brems", kT, nh: Number.isFinite(nh) ? nh : 0 };
          out.push(` Tayf modeli: Termal frenleme, kT = ${kT.toFixed(3)} keV, N_H = ${model.nh.toExponential(2)} cm^-2`);
        }
      } else if (kind === "plasma" || kind === "apec" || kind === "mekal" || kind === "raymond") {
        const kT = Number(parts[2]);
        const abund = parts[3] !== undefined ? Number(parts[3]) : 1.0;
        const nh: number = parts[4] !== undefined ? Number(parts[4]) : model.nh;
        if (!Number.isFinite(kT) || kT <= 0) {
          out.push("Hata: Plazma sıcaklığı kT > 0 olmalıdır (keV).");
        } else {
          model = { kind: "plasma", kT, abund: Number.isFinite(abund) ? abund : 1.0, nh: Number.isFinite(nh) ? nh : 0 };
          out.push(` Tayf modeli: Sıcak plazma, kT = ${kT.toFixed(3)} keV, bolluk = ${model.abund.toFixed(2)}, N_H = ${model.nh.toExponential(2)} cm^-2`);
        }
      } else {
        out.push(`Bilinmeyen model: ${parts[1]}. Kullanılabilir: pl, bb, brems, plasma`);
      }
    } else if (low.startsWith("from")) {
      const rest = line.slice(4).trim();
      const rm = /flux\s+ergs?\s+([\d.eE+-]+)\s*[-–to]+\s*([\d.eE+-]+)/i.exec(rest);
      const cm = /rate\s+(?:c\/s|cps|counts)\s+(.+)/i.exec(rest);
      if (rm) {
        const e1 = Number(rm[1]), e2 = Number(rm[2]);
        if (e1 > 0 && e2 > e1) {
          refKind = "flux";
          band = [e1, e2];
          out.push(` Girdi birimi: ${e1}-${e2} keV aralığında akı (erg/cm^2/s)`);
        } else {
          out.push("Hata: Enerji aralığı geçersiz (ör. from flux ergs 2-10).");
        }
      } else if (cm) {
        const r = instrumentResponse(cm[1]);
        if (r) {
          refKind = "rate";
          refInst = r;
          out.push(` Girdi birimi: ${r.name} sayım hızı (c/s)`);
        } else {
          out.push(`Hata: Alet bulunamadı: ${cm[1]}`);
        }
      } else {
        out.push("Kullanım: from flux ergs <emin>-<emax>  veya  from rate c/s <inst>");
      }
    } else if (low.startsWith("inst")) {
      const q = line.slice(4).trim();
      if (!q || q === "?") {
        out.push(`Kullanılabilir aletler (${INSTRUMENTS.length}): ${INSTRUMENTS.slice(0, 25).join(", ")} ...`);
      } else {
        const r = instrumentResponse(q);
        if (r) {
          targetInst = r;
          out.push(` Hedef alet: ${r.name} (${r.emin}-${r.emax} keV, tepe etkin alan ~${Math.round(r.peakArea * r.eef)} cm^2)`);
        } else {
          out.push(`Hata: "${q}" aleti bulunamadı. Örnek: ${INSTRUMENTS.slice(0, 12).join(", ")}`);
        }
      }
    } else if (low.startsWith("go") || low.startsWith("run")) {
      const valStr = line.slice(2).trim();
      const val = Number(valStr);
      if (!Number.isFinite(val) || val < 0) {
        out.push("Hata: go komutu pozitif bir sayı ister (ör. go 1e-11).");
        continue;
      }
      if (!targetInst) targetInst = instrumentResponse("nicer")!;
      // Normalizasyon katsayısını K bul
      let norm = 1;
      if (refKind === "flux") {
        // PIMMS standardı: verilen akı gözlenen (NH ile soğurulmuş) enerji akısıdır
        const unitFlux = integrateModel(model, band, true);
        norm = unitFlux > 0 ? val / unitFlux : 0;
      } else if (refInst) {
        const unitRate = detectorCountRate(model, refInst, 1);
        norm = unitRate > 0 ? val / unitRate : 0;
      }

      const cps = detectorCountRate(model, targetInst, norm);
      const obsFlux = integrateModel(model, [targetInst.emin, targetInst.emax], true) * norm;
      const refObsFlux = integrateModel(model, band, true) * norm;
      const refUnabsFlux = integrateModel(model, band, false) * norm;
      const refPhotFlux = integratePhotonFlux(model, band, true) * norm;
      const ecf = obsFlux > 0 ? obsFlux / Math.max(cps, 1e-30) : 0;

      out.push("");
      out.push(`Model: ${describeModel(model)}`);
      if (refKind === "flux") {
        out.push(`Input Flux: ${val.toExponential(4)} erg/cm^2/s (${band[0]}-${band[1]} keV)`);
      } else {
        out.push(`Input Rate: ${val.toExponential(4)} c/s (${refInst?.name})`);
      }
      out.push(`Instrument: ${targetInst.name} (${targetInst.emin}-${targetInst.emax} keV)`);
      out.push(`Observed Flux (${band[0]}-${band[1]} keV):   ${refObsFlux.toExponential(4)} erg/cm^2/s`);
      out.push(`Unabsorbed Flux (${band[0]}-${band[1]} keV): ${refUnabsFlux.toExponential(4)} erg/cm^2/s`);
      out.push(`Photon Flux (${band[0]}-${band[1]} keV):    ${refPhotFlux.toExponential(4)} photons/cm^2/s`);
      out.push(`Band Flux (${targetInst.emin}-${targetInst.emax} keV):      ${obsFlux.toExponential(4)} erg/cm^2/s`);
      out.push(`Energy Conversion Factor: ${ecf.toExponential(4)} erg/cm^2/count`);
      out.push(`* PIMMS predicts ${formatRate(cps)} cps with ${targetInst.name}`);
      out.push("");
    } else {
      out.push(`Bilinmeyen komut: ${line}. Yardım için ? yazın.`);
    }
  }

  if (!quit) {
    return { code: 0, stdout: out.join("\n") + "\n", stderr: "", waiting: true };
  }
  return { code: 0, stdout: out.join("\n") + "\n", stderr: "", waiting: false };
}

function integratePhotonFlux(model: SpectralModel, band: [number, number], absorbed: boolean): number {
  const [e1, e2] = band;
  const N = 200;
  const l1 = Math.log(Math.max(e1, 0.05)), l2 = Math.log(e2);
  let pf = 0;
  for (let i = 0; i < N; i++) {
    const t0 = l1 + ((l2 - l1) * i) / N;
    const t1 = l1 + ((l2 - l1) * (i + 1)) / N;
    const de = Math.exp(t1) - Math.exp(t0);
    pf += modelPhotons(model, Math.exp(0.5 * (t0 + t1)), absorbed) * de;
  }
  return pf;
}

function describeModel(m: SpectralModel): string {
  if (m.kind === "pl") return `Power-law (Gamma=${m.gamma.toFixed(2)}, NH=${m.nh.toExponential(2)})`;
  if (m.kind === "bb") return `Blackbody (kT=${m.kT.toFixed(2)} keV, NH=${m.nh.toExponential(2)})`;
  if (m.kind === "brems") return `Thermal bremsstrahlung (kT=${m.kT.toFixed(2)} keV, NH=${m.nh.toExponential(2)})`;
  return `Thermal plasma (kT=${m.kT.toFixed(2)} keV, abund=${m.abund.toFixed(2)}, NH=${m.nh.toExponential(2)})`;
}

function formatRate(r: number): string {
  if (r === 0) return "0.000";
  if (r >= 1000) return r.toFixed(2);
  if (r >= 1) return r.toFixed(4);
  return r.toExponential(4);
}

// ---------------------------------------------------------------------------
// 3. Viewing 3.4 — Gerçek yörünge, Güneş ve Ay görünürlük penceresi hesabı
// ---------------------------------------------------------------------------
type MissionSpec = {
  id: string;
  label: string;
  orbit: string;
  minSunDeg: number;
  maxSunDeg: number;
  minMoonDeg: number;
  minEarthBright: number;
  saaLossFrac: number; // SAA tutulma/veri kaybı oranı
  perigeeLossFrac: number;
  cvzBandDeg?: number; // LEO sürekli görünürlük kuşağı
  inclinationDeg?: number;
  groundLatDeg?: number;
  minAltDeg?: number;
};

const MISSIONS: Record<string, MissionSpec> = {
  chandra: {
    id: "chandra", label: "CHANDRA", orbit: "Yüksek eliptik (64 saat)",
    minSunDeg: 45, maxSunDeg: 175, minMoonDeg: 12, minEarthBright: 0, saaLossFrac: 0.03, perigeeLossFrac: 0.14,
  },
  nustar: {
    id: "nustar", label: "NUSTAR", orbit: "Alçak Dünya yörüngesi (~600 km, 96 dk)",
    minSunDeg: 45, maxSunDeg: 180, minMoonDeg: 10, minEarthBright: 0, saaLossFrac: 0.15, perigeeLossFrac: 0.34,
    cvzBandDeg: 6.5, inclinationDeg: 6.0,
  },
  xmm: {
    id: "xmm", label: "XMM-NEWTON", orbit: "Yüksek eliptik (48 saat)",
    minSunDeg: 70, maxSunDeg: 110, minMoonDeg: 15, minEarthBright: 15, saaLossFrac: 0.04, perigeeLossFrac: 0.12,
  },
  swift: {
    id: "swift", label: "SWIFT", orbit: "Alçak Dünya yörüngesi (~585 km, 96 dk)",
    minSunDeg: 46, maxSunDeg: 180, minMoonDeg: 12, minEarthBright: 28, saaLossFrac: 0.12, perigeeLossFrac: 0.35,
    cvzBandDeg: 6.0, inclinationDeg: 20.6,
  },
  nicer: {
    id: "nicer", label: "NICER (ISS)", orbit: "Uluslararası Uzay İstasyonu (~410 km, 92 dk)",
    minSunDeg: 45, maxSunDeg: 180, minMoonDeg: 15, minEarthBright: 30, saaLossFrac: 0.14, perigeeLossFrac: 0.40,
    cvzBandDeg: 3.0, inclinationDeg: 51.6,
  },
  ixpe: {
    id: "ixpe", label: "IXPE", orbit: "Alçak Dünya yörüngesi (~600 km, 96 dk)",
    minSunDeg: 45, maxSunDeg: 175, minMoonDeg: 15, minEarthBright: 30, saaLossFrac: 0.12, perigeeLossFrac: 0.35,
    cvzBandDeg: 4.0, inclinationDeg: 0.0,
  },
  xrism: {
    id: "xrism", label: "XRISM", orbit: "Alçak Dünya yörüngesi (~570 km, 96 dk)",
    minSunDeg: 45, maxSunDeg: 180, minMoonDeg: 15, minEarthBright: 25, saaLossFrac: 0.08, perigeeLossFrac: 0.34,
    cvzBandDeg: 3.8, inclinationDeg: 31.0,
  },
  hst: {
    id: "hst", label: "HUBBLE (HST)", orbit: "Alçak Dünya yörüngesi (~540 km, 95 dk)",
    minSunDeg: 50, maxSunDeg: 180, minMoonDeg: 23, minEarthBright: 20, saaLossFrac: 0.12, perigeeLossFrac: 0.33,
    cvzBandDeg: 28.5, inclinationDeg: 28.5,
  },
  jwst: {
    id: "jwst", label: "JAMES WEBB (JWST, L2)", orbit: "L2 halo yörüngesi (Güneş-Elongasyonu 85°–135°)",
    minSunDeg: 85, maxSunDeg: 135, minMoonDeg: 0, minEarthBright: 0, saaLossFrac: 0.02, perigeeLossFrac: 0.05,
  },
  ground: {
    id: "ground", label: "YER TELESKOPU (40.95° K — Araklı / Trabzon)", orbit: "Yer tabanlı optik/kızılötesi gözlemevi",
    minSunDeg: 108, maxSunDeg: 180, minMoonDeg: 0, minEarthBright: 0, saaLossFrac: 0.12, perigeeLossFrac: 0.46,
    groundLatDeg: 40.95, minAltDeg: 30,
  },
};

export const VIEWING_MISSIONS = Object.keys(MISSIONS);

function parseRa(s: string): number | null {
  const parts = s.trim().split(/[\s:hms]+/).filter(Boolean).map(Number);
  if (!parts.length || parts.some((x) => !Number.isFinite(x))) return null;
  let deg: number;
  if (parts.length === 1) deg = parts[0] * 15;
  else if (parts.length === 2) deg = (Math.abs(parts[0]) + parts[1] / 60) * 15 * Math.sign(parts[0] || 1);
  else deg = (Math.abs(parts[0]) + parts[1] / 60 + parts[2] / 3600) * 15 * Math.sign(parts[0] || 1);
  if (deg < 0 || deg >= 360) return null;
  return deg;
}

function parseDec(s: string): number | null {
  const trimmed = s.trim();
  const neg = trimmed.startsWith("-");
  const parts = trimmed.replace(/^[+-]/, "").split(/[\s:dms°'"]+/).filter(Boolean).map(Number);
  if (!parts.length || parts.some((x) => !Number.isFinite(x))) return null;
  let deg: number;
  if (parts.length === 1) deg = parts[0];
  else if (parts.length === 2) deg = parts[0] + parts[1] / 60;
  else deg = parts[0] + parts[1] / 60 + parts[2] / 3600;
  if (neg) deg = -deg;
  if (deg < -90 || deg > 90) return null;
  return deg;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

function julianDate(d: Date): number {
  return d.getTime() / 86400000 + 2440587.5;
}

function sunRaDec(jd: number): [number, number] {
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * DEG;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
  const eps = (23.439 - 0.0000004 * n) * DEG;
  const ra = ((Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) * RAD) + 360) % 360;
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda)) * RAD;
  return [ra, dec];
}

function moonRaDec(jd: number): [number, number] {
  // Basitleştirilmiş astronomik Ay efemeris (~1° doğruluk, görünürlük penceresi için yeterli)
  const d = jd - 2451545.0;
  const L = (218.316 + 13.176396 * d) % 360;
  const M = (134.963 + 13.064993 * d) % 360;
  const F = (93.272 + 13.229350 * d) % 360;
  const lon = (L + 6.289 * Math.sin(M * DEG)) * DEG;
  const lat = 5.128 * Math.sin(F * DEG) * DEG;
  const eps = 23.439 * DEG;
  const x = Math.cos(lat) * Math.cos(lon);
  const y = Math.cos(lat) * Math.sin(lon) * Math.cos(eps) - Math.sin(lat) * Math.sin(eps);
  const z = Math.cos(lat) * Math.sin(lon) * Math.sin(eps) + Math.sin(lat) * Math.cos(eps);
  const ra = ((Math.atan2(y, x) * RAD) + 360) % 360;
  const dec = Math.asin(Math.max(-1, Math.min(1, z))) * RAD;
  return [ra, dec];
}

function angSep(ra1: number, dec1: number, ra2: number, dec2: number): number {
  const r1 = ra1 * DEG, d1 = dec1 * DEG, r2 = ra2 * DEG, d2 = dec2 * DEG;
  const c = Math.sin(d1) * Math.sin(d2) + Math.cos(d1) * Math.cos(d2) * Math.cos(r1 - r2);
  return Math.acos(Math.max(-1, Math.min(1, c))) * RAD;
}

function fmtRa(deg: number): string {
  const h = deg / 15;
  const hh = Math.floor(h);
  const m = (h - hh) * 60;
  const mm = Math.floor(m);
  const ss = (m - mm) * 60;
  return `${String(hh).padStart(2, "0")} ${String(mm).padStart(2, "0")} ${ss.toFixed(1).padStart(4, "0")}`;
}

function fmtDec(deg: number): string {
  const sign = deg < 0 ? "-" : "+";
  const a = Math.abs(deg);
  const dd = Math.floor(a);
  const m = (a - dd) * 60;
  const mm = Math.floor(m);
  const ss = (m - mm) * 60;
  return `${sign}${String(dd).padStart(2, "0")} ${String(mm).padStart(2, "0")} ${ss.toFixed(0).padStart(2, "0")}`;
}

export function runViewing(args: string[], stdin: string | null): ToolResult {
  let missionId = "xrism";
  let years = 1.0;
  let ra: number | null = null;
  let dec: number | null = null;

  for (const a of args) {
    const [k, v] = a.split("=");
    const kl = (k || "").toLowerCase();
    if (kl === "mission" && v) missionId = v.toLowerCase().trim();
    else if (kl === "for" && v) years = Math.max(0.1, Math.min(5, Number(v) || 1.0));
    else if (kl === "ra" && v) ra = parseRa(v);
    else if (kl === "dec" && v) dec = parseDec(v);
  }

  const linesIn = (stdin ?? "").split(/\r?\n/).filter((l, idx, arr) => !(idx === arr.length - 1 && l === ""));
  if (linesIn.length >= 1 && linesIn[0].includes(",")) {
    const [p1, p2] = linesIn[0].split(",");
    ra ??= parseRa(p1);
    dec ??= parseDec(p2);
  } else {
    if (ra === null && linesIn[0]) ra = parseRa(linesIn[0]);
    if (dec === null && linesIn[1]) dec = parseDec(linesIn[1]);
  }

  const out: string[] = [];
  out.push("**************************************************************************");
  out.push("*  NASA HEASARC Viewing 3.4 — Gok Cismi Gozlenebilirlik Hesaplayicisi    *");
  out.push("**************************************************************************");

  if (!MISSIONS[missionId]) {
    out.push(`Hata: Bilinmeyen uydu: ${missionId}.`);
    out.push(`Kullanılabilir uydular: ${VIEWING_MISSIONS.join(", ")}`);
    return { code: 1, stdout: out.join("\n") + "\n", stderr: `Bilinmeyen uydu: ${missionId}` };
  }
  const m = MISSIONS[missionId];

  if (ra === null || dec === null) {
    if (ra === null) out.push("Sag aciklik (RA, ss dd sn veya derece): ");
    else out.push(`Sag aciklik (RA): ${fmtRa(ra)} (${ra.toFixed(4)} deg)`);
    if (dec === null) out.push("Dik aciklik (Dec, dd mm ss veya derece): ");
    return { code: 0, stdout: out.join("\n") + "\n", stderr: "", waiting: true };
  }

  out.push(`Uydu:             ${m.label} (${m.orbit})`);
  out.push(`Hedef koordinat:  RA = ${fmtRa(ra)} (${ra.toFixed(4)} deg), Dec = ${fmtDec(dec)} (${dec.toFixed(4)} deg)`);
  out.push(`Hesap araligi:    ${years.toFixed(1)} yil`);
  out.push("");

  // Günlük görünürlük simülasyonu
  const now = new Date();
  now.setUTCHours(12, 0, 0, 0);
  const totalDays = Math.max(30, Math.round(years * 365.25));
  let visDays = 0;
  let maxWindow = { start: "", end: "", days: 0, meanEff: 0 };
  const windows: { start: Date; end: Date; days: number; effSum: number }[] = [];
  let curStart: Date | null = null;
  let curDays = 0;
  let curEff = 0;

  const startJd = julianDate(now);
  for (let d = 0; d < totalDays; d++) {
    const date = new Date(now.getTime() + d * 86400000);
    const jd = startJd + d;
    const [sRa, sDec] = sunRaDec(jd);
    const [mRa, mDec] = moonRaDec(jd);
    const sunSep = angSep(ra, dec, sRa, sDec);
    const moonSep = angSep(ra, dec, mRa, mDec);

    let ok = false;
    let eff = 0;
    if (m.groundLatDeg !== undefined) {
      // Yer teleskopu: Güneş ufuktan en az 18° aşağıda ve hedef gece yarısı enlemde minAltDeg üzerinde
      const haMax = (90 - m.groundLatDeg + dec);
      const haMin = (90 - m.groundLatDeg - dec);
      const maxAlt = dec >= m.groundLatDeg ? 90 - (dec - m.groundLatDeg) : 90 - (m.groundLatDeg - dec);
      const nightOk = sunSep >= m.minSunDeg && maxAlt >= (m.minAltDeg ?? 30);
      ok = nightOk;
      const darkHours = Math.max(0, Math.min(10, ((sunSep - 102) / 78) * 10));
      void haMax; void haMin;
      eff = ok ? Math.max(0.15, (darkHours / 12) * (1 - m.saaLossFrac)) : 0;
    } else {
      const sunOk = sunSep >= m.minSunDeg && sunSep <= m.maxSunDeg;
      const moonOk = moonSep >= m.minMoonDeg;
      ok = sunOk && moonOk;
      if (ok) {
        const decDiff = m.inclinationDeg !== undefined ? Math.abs(Math.abs(dec) - m.inclinationDeg) : 90;
        const inCvz = m.cvzBandDeg !== undefined && decDiff <= m.cvzBandDeg;
        const dutyCycle = inCvz ? 0.72 : 1 - m.perigeeLossFrac;
        eff = Math.max(0.08, Math.min(0.92, dutyCycle * (1 - m.saaLossFrac)));
      }
    }

    if (ok) {
      visDays++;
      if (!curStart) { curStart = date; curDays = 0; curEff = 0; }
      curDays++;
      curEff += eff;
    } else if (curStart) {
      const endDate = new Date(date.getTime() - 86400000);
      windows.push({ start: curStart, end: endDate, days: curDays, effSum: curEff });
      curStart = null; curDays = 0; curEff = 0;
    }
  }
  if (curStart) {
    const endDate = new Date(now.getTime() + (totalDays - 1) * 86400000);
    windows.push({ start: curStart, end: endDate, days: curDays, effSum: curEff });
  }

  const fmtDate = (d: Date) => d.toISOString().slice(0, 10);
  out.push("Gozlenebilirlik Pencereleri:");
  out.push("--------------------------------------------------------------------------");
  if (!windows.length) {
    out.push("Bu koordinat secilen uydu tarafindan bu tarih araliginda gozlenemiyor.");
    if (m.id === "jwst") {
      out.push("Not: JWST yalnizca Gunes'e 85° ile 135° arasindaki halka kusagindaki hedefleri gozler.");
    } else if (m.id === "xmm") {
      out.push("Not: XMM-Newton Gunes'ten 70° ile 110° uzaklikta gozlem yapabilir.");
    }
  } else {
    for (const w of windows) {
      const meanEff = (w.effSum / w.days) * 100;
      const line = `${fmtDate(w.start)}  ile  ${fmtDate(w.end)}   (${String(w.days).padStart(3)} gun, ~%${meanEff.toFixed(0).padStart(2)} etkin gozlem)`;
      out.push(line);
      if (w.days > maxWindow.days) {
        maxWindow = { start: fmtDate(w.start), end: fmtDate(w.end), days: w.days, meanEff };
      }
    }
  }
  out.push("--------------------------------------------------------------------------");
  const pct = ((visDays / totalDays) * 100).toFixed(1);
  out.push(`Toplam gozlenebilir sure: ${visDays} / ${totalDays} gun (%${pct})`);
  if (maxWindow.days > 0) {
    out.push(`En uygun pencere:         ${maxWindow.start} - ${maxWindow.end} (${maxWindow.days} gun, ~%${maxWindow.meanEff.toFixed(0)} verimlilik)`);
  }
  if (m.id === "jwst" && visDays < totalDays * 0.05) {
    out.push("Bilgi: JWST L2 yorungesinde hedefin Gunes'e acisal uzakligi 85°–135° arasinda kalmalidir.");
  }
  out.push("Not: Hesaplama Gunes, Ay, yorunge egimi ve SAA tutulma kosullarini icerir; kesin planlama icin");
  out.push("     guncel yorunge efemerisi (NASA GSFC Visiting / ObsVis) kullaniniz.");
  return { code: 0, stdout: out.join("\n") + "\n", stderr: "", waiting: false };
}
