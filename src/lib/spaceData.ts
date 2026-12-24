export type SpaceBody = {
  id: string;
  name: string;
  englishName: string;
  kind: "planet" | "moon";
  texture: string;
  nightTexture?: string;
  cloudsTexture?: string;
  ringsTexture?: string;
  radiusKm: string;
  day: string;
  year: string;
  moons: string;
  distance: string;
  description: string;
  accent: string;
};

/**
 * Display metadata is intentionally separate from the texture files. Distances
 * and sizes are approximate educational values, not an ephemeris.
 */
export const SPACE_BODIES: SpaceBody[] = [
  {
    id: "earth",
    name: "Dünya",
    englishName: "Earth",
    kind: "planet",
    texture: "data/space/earth-day.jpg",
    nightTexture: "data/space/earth-night.jpg",
    cloudsTexture: "data/space/earth-clouds.jpg",
    radiusKm: "6.371 km",
    day: "23 sa 56 dk",
    year: "365,25 gün",
    moons: "1",
    distance: "1 AU · Güneş'ten",
    description: "Mavi okyanusları, bulut katmanı ve gece şehir ışıklarıyla gerçek yüzey dokusuna sahip interaktif küre.",
    accent: "#75bfff",
  },
  {
    id: "moon",
    name: "Ay",
    englishName: "Moon",
    kind: "moon",
    texture: "data/space/moon.jpg",
    radiusKm: "1.737 km",
    day: "29,5 gün · eş zamanlı",
    year: "27,3 gün · yörünge",
    moons: "—",
    distance: "384.400 km · Dünya'dan",
    description: "Kraterleri ve denizleriyle Dünya'nın doğal uydusu. Yüzey dokusu küre üzerinde dönebilir ve yakınlaştırılabilir.",
    accent: "#d8d5c9",
  },
  {
    id: "mercury",
    name: "Merkür",
    englishName: "Mercury",
    kind: "planet",
    texture: "data/space/mercury.jpg",
    radiusKm: "2.440 km",
    day: "58,6 gün",
    year: "88 gün",
    moons: "0",
    distance: "0,39 AU · Güneş'ten",
    description: "Güneş'e en yakın gezegen; kraterli yüzeyi ve ince atmosferiyle Güneş Sistemi'nin küçük kayalık dünyası.",
    accent: "#b8b0a4",
  },
  {
    id: "venus",
    name: "Venüs",
    englishName: "Venus",
    kind: "planet",
    texture: "data/space/venus.jpg",
    radiusKm: "6.052 km",
    day: "243 gün · geriye dönük",
    year: "224,7 gün",
    moons: "0",
    distance: "0,72 AU · Güneş'ten",
    description: "Yoğun atmosferi ve sarı-kahverengi bulut dokusuyla Güneş Sistemi'nin en sıcak gezegeni.",
    accent: "#e5c78e",
  },
  {
    id: "mars",
    name: "Mars",
    englishName: "Mars",
    kind: "planet",
    texture: "data/space/mars.jpg",
    radiusKm: "3.390 km",
    day: "24 sa 37 dk",
    year: "687 gün",
    moons: "2",
    distance: "1,52 AU · Güneş'ten",
    description: "Kızıl toprakları, kutup buzulları ve dev volkanlarıyla Dünya'ya en çok benzeyen kayalık gezegenlerden biri.",
    accent: "#e58b62",
  },
  {
    id: "jupiter",
    name: "Jüpiter",
    englishName: "Jupiter",
    kind: "planet",
    texture: "data/space/jupiter.jpg",
    radiusKm: "69.911 km",
    day: "9 sa 56 dk",
    year: "11,86 yıl",
    moons: "Çok sayıda",
    distance: "5,20 AU · Güneş'ten",
    description: "Dev gaz gezegeni; bantlı atmosferi ve Büyük Kırmızı Leke'siyle Güneş Sistemi'nin en büyük dünyası.",
    accent: "#d9b28c",
  },
  {
    id: "saturn",
    name: "Satürn",
    englishName: "Saturn",
    kind: "planet",
    texture: "data/space/saturn.jpg",
    ringsTexture: "data/space/saturn-rings.png",
    radiusKm: "58.232 km",
    day: "10 sa 42 dk",
    year: "29,45 yıl",
    moons: "Çok sayıda",
    distance: "9,58 AU · Güneş'ten",
    description: "Buz ve kaya parçacıklarından oluşan geniş halkalarıyla tanınan dev gaz gezegeni.",
    accent: "#e6d39c",
  },
  {
    id: "uranus",
    name: "Uranüs",
    englishName: "Uranus",
    kind: "planet",
    texture: "data/space/uranus.jpg",
    radiusKm: "25.362 km",
    day: "17 sa 14 dk · geriye dönük",
    year: "84 yıl",
    moons: "28+",
    distance: "19,2 AU · Güneş'ten",
    description: "Yanı yatarak dönen, soluk mavi-yeşil buz devi. Yüzeyinde belirgin bulut bantları az görünür.",
    accent: "#9edddd",
  },
  {
    id: "neptune",
    name: "Neptün",
    englishName: "Neptune",
    kind: "planet",
    texture: "data/space/neptune.jpg",
    radiusKm: "24.622 km",
    day: "16 sa 6 dk",
    year: "164,8 yıl",
    moons: "16+",
    distance: "30,1 AU · Güneş'ten",
    description: "Güneş Sistemi'nin en uzak gezegeni; derin mavi atmosferi ve hızlı rüzgarlarıyla buz devi.",
    accent: "#7399ee",
  },
];

export type EarthLocation = {
  id: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
};

/** A small offline gazetteer for demonstrations; not a complete city database. */
export const EARTH_LOCATIONS: EarthLocation[] = [
  { id: "istanbul", name: "İstanbul", country: "Türkiye", lat: 41.0082, lon: 28.9784 },
  { id: "ankara", name: "Ankara", country: "Türkiye", lat: 39.9334, lon: 32.8597 },
  { id: "london", name: "Londra", country: "Birleşik Krallık", lat: 51.5074, lon: -0.1278 },
  { id: "paris", name: "Paris", country: "Fransa", lat: 48.8566, lon: 2.3522 },
  { id: "berlin", name: "Berlin", country: "Almanya", lat: 52.52, lon: 13.405 },
  { id: "new-york", name: "New York", country: "ABD", lat: 40.7128, lon: -74.006 },
  { id: "san-francisco", name: "San Francisco", country: "ABD", lat: 37.7749, lon: -122.4194 },
  { id: "sao-paulo", name: "São Paulo", country: "Brezilya", lat: -23.5505, lon: -46.6333 },
  { id: "cairo", name: "Kahire", country: "Mısır", lat: 30.0444, lon: 31.2357 },
  { id: "cape-town", name: "Cape Town", country: "Güney Afrika", lat: -33.9249, lon: 18.4241 },
  { id: "tokyo", name: "Tokyo", country: "Japonya", lat: 35.6762, lon: 139.6503 },
  { id: "sydney", name: "Sidney", country: "Avustralya", lat: -33.8688, lon: 151.2093 },
];

export type GalaxyView = {
  id: "milkyway" | "andromeda";
  name: string;
  englishName: string;
  image: string;
  credit: string;
  license: string;
  source: string;
  description: string;
  fact: string;
  artist: boolean;
};

export const GALAXY_VIEWS: GalaxyView[] = [
  {
    id: "milkyway",
    name: "Samanyolu",
    englishName: "Milky Way",
    image: "data/space/milky-way.jpg",
    credit: "NASA/JPL-Caltech/ESO/R. Hurt · ESO eso1339g",
    license: "CC BY 4.0",
    source: "https://www.eso.org/public/images/eso1339g/",
    description: "Araştırma verilerinden oluşturulmuş sanatçı izlenimi haritası. Samanyolu'nun içinde yaşadığımız için doğrudan bir fotoğrafı yoktur.",
    fact: "Sanatçı haritası · Güneş diskin içindedir",
    artist: true,
  },
  {
    id: "andromeda",
    name: "Andromeda Gökadası",
    englishName: "Andromeda Galaxy · M31",
    image: "data/space/andromeda.jpg",
    credit: "T.A. Rector & B.A. Wolpa / NOIRLab / NSF / AURA · noao-m31",
    license: "CC BY 4.0",
    source: "https://noirlab.edu/public/images/noao-m31/",
    description: "Kitt Peak'teki 0,9 metrelik teleskopla çekilmiş gerçek renkli gözlem görüntüsü. Yakınlaştırma ve döndürme ile incelenebilir.",
    fact: "Yaklaşık 2,2 milyon ışık yılı · sarmal gökada",
    artist: false,
  },
];

export function spaceBodyById(id: string | null): SpaceBody | null {
  return SPACE_BODIES.find((body) => body.id === id) ?? null;
}

export function galaxyViewById(id: string | null): GalaxyView | null {
  return GALAXY_VIEWS.find((view) => view.id === id) ?? null;
}

export function earthLocationById(id: string | null): EarthLocation | null {
  return EARTH_LOCATIONS.find((location) => location.id === id) ?? null;
}

function includesQuery(value: string, query: string): boolean {
  return value.toLocaleLowerCase("tr").includes(query);
}

export function filterSpaceBodies(query: string): SpaceBody[] {
  const q = query.trim().toLocaleLowerCase("tr");
  if (!q) return SPACE_BODIES;
  return SPACE_BODIES.filter((body) =>
    [body.name, body.englishName, body.kind === "moon" ? "uydu" : "gezegen"].some((value) => includesQuery(value, q)),
  );
}

export function filterEarthLocations(query: string): EarthLocation[] {
  const q = query.trim().toLocaleLowerCase("tr");
  if (!q) return EARTH_LOCATIONS;
  return EARTH_LOCATIONS.filter((location) => [location.name, location.country].some((value) => includesQuery(value, q)));
}

export function filterGalaxyViews(query: string): GalaxyView[] {
  const q = query.trim().toLocaleLowerCase("tr");
  if (!q) return GALAXY_VIEWS;
  return GALAXY_VIEWS.filter((view) => [view.name, view.englishName].some((value) => includesQuery(value, q)));
}

export function formatLatLon(lat: number, lon: number): string {
  const latitude = `${Math.abs(lat).toFixed(2)}° ${lat >= 0 ? "K" : "G"}`;
  const longitude = `${Math.abs(lon).toFixed(2)}° ${lon >= 0 ? "D" : "B"}`;
  return `${latitude} · ${longitude}`;
}
