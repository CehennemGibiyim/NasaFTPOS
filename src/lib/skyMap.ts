/** Offline, pinned HYG/OpenNGC catalog and sky-map helpers. */
import starCatalog from "../data/map/stars.json";
import structureCatalog from "../data/map/structures.json";

export type SkyObjectKind = "galaxy" | "nebula" | "cluster" | "star" | "center";
export type DistanceMethod = "catalog" | "parallax" | "redshift" | null;

export type SkyObject = {
  id: string;
  name: string;
  alias?: string;
  kind: SkyObjectKind;
  /** J2000 right ascension, in degrees. */
  ra: number;
  /** J2000 declination, in degrees. */
  dec: number;
  /** Distance in light years; null means that only a direction is known. */
  distanceLy: number | null;
  distancePc: number | null;
  distanceMethod: DistanceMethod;
  constellation: string;
  description: string;
  source: "HYG v4.1" | "OpenNGC";
  catalogId?: string;
  messier?: string | null;
  magnitude?: number | null;
  spectralType?: string | null;
  colorIndex?: number | null;
  angularSizeArcmin?: number | null;
  minorAxisArcmin?: number | null;
  hubbleType?: string | null;
  /** Includes catalog identifiers and original names for search. */
  searchText: string;
};

export const KIND_LABEL: Record<SkyObjectKind, string> = {
  galaxy: "Gökada",
  nebula: "Bulutsu",
  cluster: "Yıldız kümesi",
  star: "Yıldız",
  center: "Galaksi merkezi",
};

export const KIND_COLOR: Record<SkyObjectKind, string> = {
  galaxy: "#8cc8ff",
  nebula: "#ff9a9a",
  cluster: "#ffd18a",
  star: "#fff4c2",
  center: "#ff9a3c",
};

type StarRow = {
  id: string;
  name: string;
  alias?: string | null;
  kind: string;
  ra: number;
  dec: number;
  distancePc: number | null;
  distanceLy: number | null;
  distanceMethod: DistanceMethod;
  mag?: number | null;
  ci?: number | null;
  spect?: string | null;
  constellation?: string | null;
  source: string;
};

type StructureRow = {
  id: string;
  catalogId: string;
  name: string;
  alias?: string | null;
  kind: string;
  ra: number;
  dec: number;
  distancePc: number | null;
  distanceLy: number | null;
  distanceMethod: DistanceMethod;
  mag?: number | null;
  magV?: number | null;
  magB?: number | null;
  angularSizeArcmin?: number | null;
  minorAxisArcmin?: number | null;
  constellation?: string | null;
  messier?: string | null;
  hubble?: string | null;
  redshift?: number | null;
  parallax?: number | null;
  source: string;
};

const CONSTELLATION_NAMES: Record<string, string> = {
  And: "Andromeda", Ant: "Pompa", Aqr: "Kova", Ara: "Suna", Ari: "Koç", Aur: "Arabacı", Boo: "Çoban",
  Cae: "Heykeltıraş", Cam: "Zürafa", Cnc: "Yengeç", CVn: "Av Köpekleri", CMa: "Büyük Köpek",
  CMi: "Küçük Köpek", Cap: "Oğlak", Car: "Karina", Cas: "Kraliçe", Cen: "Erboğa",
  Cep: "Kral", Cet: "Balina", Cha: "Kameleo", Cir: "Pergel", Col: "Güvercin",
  Com: "Berenis'in Saçı", CrA: "Güney Tacı", CrB: "Kuzey Tacı", Crv: "Kuzgun", Crt: "Kadeh", Cru: "Güney Haçı", Cyg: "Kuğu",
  Del: "Yunus", Dor: "Kılıçbalığı", Dra: "Ejderha", Equ: "At", Eri: "Irmak",
  For: "Fornax", Gem: "İkizler", Gru: "Turna", Her: "Herkül", Hor: "Saat",
  Hyi: "Su Yılanı", Ind: "Hindistan", Lac: "Kertenkele", Leo: "Aslan",
  LMi: "Küçük Aslan", Lep: "Tavşan", Lib: "Terazi", Lup: "Kurt", Lyn: "Vaşak",
  Lyr: "Çalgı", Men: "Masa", Mic: "Mikroskop", Mon: "Tek Boynuz", Mus: "Sinekkapan",
  Nor: "Cetvel", Oct: "Sekstant", Oph: "Yılancı", Ori: "Avcı", Pav: "Tavus",
  Peg: "Pegaz", Per: "Kahraman", Phe: "Feniks", Pic: "Ressam", Psc: "Balıklar",
  PsA: "Güney Balığı", Pup: "Pupa", Pyx: "Pusula", Ret: "Ağ", Sge: "Ok",
  Sgr: "Yay", Sco: "Akrep", Scl: "Heykeltıraş", Sct: "Kalkan", Ser: "Yılan",
  Sex: "Sekstant", Tau: "Boğa", Tel: "Teleskop", Tri: "Üçgen", TrA: "Güney Üçgeni", Tuc: "Tukan",
  UMa: "Büyük Ayı", UMi: "Küçük Ayı", Vel: "Yelken", Vir: "Başak", Vol: "Uçan Balık",
  Vul: "Tilki",
};

// Keep familiar Turkish display names while retaining the original catalog
// names in searchText and alias. These are presentation labels, not new data.
const LOCALIZED: Record<string, { name: string; aliases?: string[]; description?: string }> = {
  "HYG-32263": { name: "Akyıldız", aliases: ["Sirius"] },
  "HYG-27919": { name: "Betelgeuse", aliases: ["Alpha Orionis"] },
  "HYG-90979": { name: "Vega", aliases: ["Alpha Lyrae"] },
  "HYG-Sol": { name: "Güneş", aliases: ["Sol"] },
  "OpenNGC-NGC0224": { name: "Andromeda Gökadası", aliases: ["M31", "Andromeda Galaxy"] },
  "OpenNGC-NGC0598": { name: "Üçgen Gökadası", aliases: ["M33", "Triangulum Galaxy"] },
  "OpenNGC-NGC1976": { name: "Avcı Bulutsusu", aliases: ["M42", "Orion Nebula"] },
  "OpenNGC-Mel022": { name: "Ülker", aliases: ["M45", "Pleiades"] },
  "OpenNGC-NGC1952": { name: "Yengeç Bulutsusu", aliases: ["M1", "Crab Nebula"] },
  "OpenNGC-NGC5194": { name: "Girdap Gökadası", aliases: ["M51", "Whirlpool Galaxy"] },
  "OpenNGC-NGC4594": { name: "Sombrero Gökadası", aliases: ["M104", "Sombrero Galaxy"] },
  "OpenNGC-ESO056-115": { name: "Büyük Macellan Bulutu", aliases: ["LMC", "Large Magellanic Cloud"] },
  "OpenNGC-NGC0292": { name: "Küçük Macellan Bulutu", aliases: ["SMC", "Small Magellanic Cloud"] },
  "OpenNGC-NGC6205": { name: "Hercules Küresel Kümesi", aliases: ["M13", "Hercules Globular Cluster"] },
  "OpenNGC-NGC4486": { name: "Virgo A Gökadası", aliases: ["M87", "Virgo Galaxy"] },
  "OpenNGC-NGC3031": { name: "Bode Gökadası", aliases: ["M81", "Bode's Galaxy"] },
  "OpenNGC-NGC3034": { name: "Sigar Gökadası", aliases: ["M82", "Cigar Galaxy"] },
};

function constellationName(value: string | null | undefined): string {
  if (!value) return "—";
  return CONSTELLATION_NAMES[value] ?? value;
}

function uniqueAliases(values: Array<string | null | undefined>): string {
  const parts = values.flatMap((value) => value?.split(",").map((part) => part.trim()).filter(Boolean) ?? []);
  return [...new Set(parts)].join(", ");
}

function distanceDescription(distanceMethod: DistanceMethod): string {
  if (distanceMethod === "parallax") return "OpenNGC parallax ölçümünden türetilmiş uzaklık";
  if (distanceMethod === "redshift") return "Kırmızıya kaymadan Hubble yasasıyla tahmin edilen uzaklık";
  if (distanceMethod === "catalog") return "HYG v4.1 kataloğundaki mesafe";
  return "Mesafe bilinmiyor; haritada yalnızca gökyüzü yönü gösteriliyor";
}

function makeStar(row: StarRow): SkyObject {
  const localized = LOCALIZED[row.id];
  const originalName = row.name;
  const aliases = uniqueAliases([row.alias, ...(localized?.aliases ?? [])]);
  const name = localized?.name ?? originalName;
  const constellation = constellationName(row.constellation);
  const description = localized?.description ??
    `HYG v4.1 yıldız kaydı. ${row.spect ? `Spektral tür: ${row.spect}. ` : ""}${distanceDescription(row.distanceMethod)}.`;
  return {
    id: row.id,
    name,
    alias: aliases || undefined,
    kind: "star",
    ra: row.ra,
    dec: row.dec,
    distanceLy: row.distanceLy,
    distancePc: row.distancePc,
    distanceMethod: row.distanceMethod,
    constellation,
    description,
    source: "HYG v4.1",
    magnitude: row.mag,
    spectralType: row.spect,
    colorIndex: row.ci,
    searchText: [name, originalName, row.alias ?? "", ...(localized?.aliases ?? []), row.id, constellation, row.constellation ?? ""].join(" "),
  };
}

function makeStructure(row: StructureRow): SkyObject {
  const localized = LOCALIZED[row.id];
  const originalName = row.name;
  const aliases = uniqueAliases([row.alias, ...(localized?.aliases ?? [])]);
  const name = localized?.name ?? originalName;
  const constellation = constellationName(row.constellation);
  const kind: SkyObjectKind = row.kind === "galaxy" ? "galaxy" : row.kind === "cluster" ? "cluster" : "nebula";
  const description = localized?.description ??
    `OpenNGC ${row.catalogId} kaydı. ${row.hubble ? `Morfolojik tür: ${row.hubble}. ` : ""}${distanceDescription(row.distanceMethod)}.`;
  return {
    id: row.id,
    name,
    alias: aliases || row.catalogId,
    kind,
    ra: row.ra,
    dec: row.dec,
    distanceLy: row.distanceLy,
    distancePc: row.distancePc,
    distanceMethod: row.distanceMethod,
    constellation,
    description,
    source: "OpenNGC",
    catalogId: row.catalogId,
    messier: row.messier,
    magnitude: row.mag,
    angularSizeArcmin: row.angularSizeArcmin,
    minorAxisArcmin: row.minorAxisArcmin,
    hubbleType: row.hubble,
    searchText: [name, originalName, row.alias ?? "", ...(localized?.aliases ?? []), row.id, row.catalogId, row.messier ?? "", constellation, row.constellation ?? ""].join(" "),
  };
}

const stars = (starCatalog.stars as unknown as StarRow[]).map(makeStar);
const structures = (structureCatalog.structures as unknown as StructureRow[]).map(makeStructure);

// Featured objects lead the sidebar; the complete pinned subset remains
// searchable and available to both map views.
const FEATURED_IDS = [
  "OpenNGC-NGC0224", "OpenNGC-NGC1976", "OpenNGC-Mel022", "OpenNGC-NGC0598",
  "OpenNGC-NGC1952", "OpenNGC-NGC5194", "OpenNGC-NGC4594", "OpenNGC-ESO056-115",
  "OpenNGC-NGC0292", "HYG-32263", "HYG-27919", "HYG-90979",
];
const featuredRank = new Map(FEATURED_IDS.map((id, index) => [id, index]));

export const SKY_OBJECTS: SkyObject[] = [...stars, ...structures].sort((a, b) => {
  const aRank = featuredRank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
  const bRank = featuredRank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
  return aRank - bRank || a.name.localeCompare(b.name, "tr") || a.id.localeCompare(b.id);
});

const OBJECT_BY_ID = new Map(SKY_OBJECTS.map((object) => [object.id, object]));

export function findSkyObject(id: string | null): SkyObject | null {
  return id ? OBJECT_BY_ID.get(id) ?? null : null;
}

function relevance(object: SkyObject, query: string): number {
  const name = object.name.toLocaleLowerCase("tr");
  const alias = (object.alias ?? "").toLocaleLowerCase("tr");
  if (name === query || alias === query || object.messier?.toLocaleLowerCase("tr") === query) return 0;
  if (name.startsWith(query) || alias.startsWith(query)) return 1;
  return 2;
}

export function filterSkyObjects(query: string): SkyObject[] {
  const q = query.trim().toLocaleLowerCase("tr");
  if (!q) return SKY_OBJECTS;
  return SKY_OBJECTS
    .filter((object) => object.searchText.toLocaleLowerCase("tr").includes(q))
    .sort((a, b) => relevance(a, q) - relevance(b, q) || a.name.localeCompare(b.name, "tr"));
}

/** Equirectangular atlas coordinate: 1000 × 500 world units. */
export function skyPosition(ra: number, dec: number): { x: number; y: number } {
  return { x: (ra / 360) * 1000, y: ((90 - dec) / 180) * 500 };
}

export function formatRa(degrees: number): string {
  const total = Math.round((((degrees % 360) + 360) % 360) / 15 * 3600) % (24 * 3600);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${hours} sa ${minutes} dk ${seconds} sn`;
}

export function formatDec(degrees: number): string {
  const sign = degrees < 0 ? "−" : "+";
  const total = Math.round(Math.abs(degrees) * 3600);
  const degreesPart = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return `${sign}${degreesPart}° ${minutes}′ ${seconds}″`;
}

export function formatDistance(lightYears: number | null): string {
  if (lightYears === null) return "Yön yalnızca · mesafe bilinmiyor";
  if (lightYears === 0) return "Güneş konumu";
  if (lightYears < 1000) return `${lightYears.toLocaleString("tr-TR", { maximumFractionDigits: 1 })} ışık yılı`;
  if (lightYears < 1_000_000)
    return `${(lightYears / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} bin ışık yılı`;
  return `${(lightYears / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} milyon ışık yılı`;
}

export function formatDistanceMethod(method: DistanceMethod): string {
  if (method === "parallax") return "Parallax türevi";
  if (method === "redshift") return "Hubble yasası tahmini";
  if (method === "catalog") return "Katalog mesafesi";
  return "Yalnızca yön";
}
