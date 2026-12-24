export type SolarObjectKind = "star" | "terrestrial" | "gas" | "ice";

export type SolarLayer = {
  name: string;
  composition: string;
  color: string;
};

/**
 * Scientific values are educational reference values, not a live ephemeris.
 * orbitRadius and visualRadius are deliberately compressed for a single view.
 */
export type SolarObject = {
  id: string;
  name: string;
  englishName: string;
  kind: SolarObjectKind;
  texture: string;
  atmosphereTexture?: string;
  cloudsTexture?: string;
  nightTexture?: string;
  ringsTexture?: string;
  accent: string;
  radiusKm: string;
  mass: string;
  distance: string;
  orbitalPeriod: string;
  rotation: string;
  axialTilt: string;
  temperature: string;
  gravity: string;
  moons: string;
  atmosphere: string;
  gases: string;
  layers: SolarLayer[];
  description: string;
  fact: string;
  sourceUrl: string;
  factUrl: string;
  orbitDistanceAu: number;
  orbitalPeriodDays: number;
  orbitRadius: number;
  visualRadius: number;
  orbitInclination: number;
  initialAngle: number;
  ringColor?: string;
};

const handbook = (id: string) => `https://www.solarsystemscope.com/spacepedia/handbook/${id}`;
const factSheet = (id: string) => `https://nssdc.gsfc.nasa.gov/planetary/factsheet/${id}fact.html`;

const rockyLayers = (core: string): SolarLayer[] => [
  { name: "Kabuğu", composition: "Silikat kaya ve yüzey malzemeleri", color: "#a89a86" },
  { name: "Manto", composition: "Katı silikat kaya", color: "#76645a" },
  { name: "Çekirdek", composition: core, color: "#d5b47a" },
];

const giantLayers = (ice = false): SolarLayer[] => [
  { name: "Atmosfer", composition: ice ? "Hidrojen, helyum ve metan gazları" : "Moleküler hidrojen ve helyum", color: "#77b9e8" },
  { name: "Manto", composition: ice ? "Sıcak ve yoğun su–amonyak–metan akışkanı" : "Sıvı metalik hidrojen ve helyum", color: ice ? "#5386b8" : "#b58b68" },
  { name: "Çekirdek", composition: ice ? "Silikat ve demir–nikel kaya" : "Yoğun kaya/buz karışımı; bileşim kesin bilinmiyor", color: "#e1c28e" },
];

export const SOLAR_OBJECTS: SolarObject[] = [
  {
    id: "sun",
    name: "Güneş",
    englishName: "Sun",
    kind: "star",
    texture: "data/space/sun.jpg",
    accent: "#ffd36a",
    radiusKm: "695.700 km",
    mass: "1,989 × 10³⁰ kg",
    distance: "Güneş Sistemi’nin merkezi",
    orbitalPeriod: "Yörüngesi yok",
    rotation: "Yaklaşık 25–35 gün",
    axialTilt: "7,25°",
    temperature: "Yüzey ≈ 5.500 °C · çekirdek ≈ 15 milyon °C",
    gravity: "Yüzey ≈ 274 m/s²",
    moons: "8 gezegen ve çok sayıda küçük cisim",
    atmosphere: "Plazma ve manyetik etkin bir yıldız; katı yüzeyi yoktur.",
    gases: "Başlıca hidrojen ve helyum; eser ağır elementler",
    layers: [
      { name: "Korona", composition: "Dış plazma ve manyetik aktivite", color: "#ffd37a" },
      { name: "Fotosfer", composition: "Görünen plazma yüzeyi", color: "#f5a623" },
      { name: "İç yapı", composition: "Hidrojen füzyonu; radyatif ve konvektif katmanlar", color: "#e86f32" },
    ],
    description: "Güneş Sistemi’nin kütleçekimsel merkezi ve ışık/ısı kaynağı. Doku, Solar System Scope’un equirectangular Güneş haritasıdır.",
    fact: "Güneş, hidrojen füzyonuyla enerji üretir; gezegenlerin yörüngelerini belirleyen kütleçekimi sağlar.",
    sourceUrl: handbook("sun"),
    factUrl: "https://science.nasa.gov/sun/facts/",
    orbitDistanceAu: 0,
    orbitalPeriodDays: 0,
    orbitRadius: 0,
    visualRadius: 2.25,
    orbitInclination: 0,
    initialAngle: 0,
  },
  {
    id: "mercury",
    name: "Merkür",
    englishName: "Mercury",
    kind: "terrestrial",
    texture: "data/space/mercury.jpg",
    accent: "#b8b0a4",
    radiusKm: "2.440 km",
    mass: "0,330 × 10²⁴ kg",
    distance: "57,9 milyon km · 0,387 AU",
    orbitalPeriod: "88 gün",
    rotation: "1.407,6 saat · 58,6 gün",
    axialTilt: "0,034°",
    temperature: "Ortalama ≈ 167 °C; büyük gündüz/gece farkı",
    gravity: "3,7 m/s²",
    moons: "0",
    atmosphere: "Çok ince ekzosfer; ısıyı tutamaz.",
    gases: "Oksijen, sodyum, hidrojen, helyum ve potasyum (çok düşük yoğunluk)",
    layers: rockyLayers("Erimiş demir açısından zengin çekirdek"),
    description: "Güneş’e en yakın ve en küçük gezegen. Ay’a benzer kraterli yüzeyi ve büyük sıcaklık değişimleri vardır.",
    fact: "Atmosferi neredeyse yoktur; bu yüzden yüzey gündüz çok ısınır, gece hızla soğur.",
    sourceUrl: handbook("mercury"),
    factUrl: factSheet("mercury"),
    orbitDistanceAu: 0.387,
    orbitalPeriodDays: 88,
    orbitRadius: 4.5,
    visualRadius: 0.5,
    orbitInclination: 7,
    initialAngle: 0.4,
  },
  {
    id: "venus",
    name: "Venüs",
    englishName: "Venus",
    kind: "terrestrial",
    texture: "data/space/venus.jpg",
    atmosphereTexture: "data/space/venus-atmosphere.jpg",
    accent: "#e5c78e",
    radiusKm: "6.052 km",
    mass: "4,87 × 10²⁴ kg",
    distance: "108,2 milyon km · 0,723 AU",
    orbitalPeriod: "224,7 gün",
    rotation: "−5.832,5 saat · geriye dönük",
    axialTilt: "177,4° · geriye dönük",
    temperature: "Ortalama ≈ 464 °C",
    gravity: "8,9 m/s²",
    moons: "0",
    atmosphere: "Yoğun karbondioksit atmosferi ve sülfürik asit bulutları; sera etkisi çok güçlü.",
    gases: "Başlıca karbondioksit, azot ve kükürtdioksit; sülfürik asit bulutları",
    layers: [
      { name: "Kabuğu", composition: "Çoğunlukla bazaltik silikat kaya", color: "#b89b72" },
      { name: "Manto", composition: "Katı silikat kaya", color: "#806b5c" },
      { name: "Dış çekirdek", composition: "Sıvı demir ve nikel", color: "#d5a46d" },
      { name: "İç çekirdek", composition: "Katı demir ve nikel", color: "#f0d29a" },
    ],
    description: "Dünya ile boyutça benzer ama yoğun bulutları ve aşırı sıcak, yoğun atmosferiyle çok farklı bir dünyadır.",
    fact: "Sülfürik asit bulutları ışığı yansıtır; karbondioksit ise ısıyı hapsederek yüzeyi yaklaşık 464 °C’ye ulaştırır.",
    sourceUrl: handbook("venus"),
    factUrl: factSheet("venus"),
    orbitDistanceAu: 0.723,
    orbitalPeriodDays: 224.7,
    orbitRadius: 6,
    visualRadius: 0.72,
    orbitInclination: 3.4,
    initialAngle: 2.1,
  },
  {
    id: "earth",
    name: "Dünya",
    englishName: "Earth",
    kind: "terrestrial",
    texture: "data/space/earth-day.jpg",
    nightTexture: "data/space/earth-night.jpg",
    cloudsTexture: "data/space/earth-clouds.jpg",
    accent: "#75bfff",
    radiusKm: "6.371 km",
    mass: "5,97 × 10²⁴ kg",
    distance: "149,6 milyon km · 1 AU",
    orbitalPeriod: "365,2 gün",
    rotation: "23,9 saat",
    axialTilt: "23,4°",
    temperature: "Ortalama ≈ 15 °C",
    gravity: "9,8 m/s²",
    moons: "1 · Ay",
    atmosphere: "Azot–oksijen ağırlıklı atmosfer; su buharı, bulutlar ve manyetosfer.",
    gases: "Azot, oksijen, argon, karbondioksit ve değişken su buharı",
    layers: [
      { name: "Kabuğu", composition: "Çoğunlukla bazaltik silikat kaya", color: "#7fa56f" },
      { name: "Manto", composition: "Katı silikat kaya; levha tektoniği", color: "#9a6658" },
      { name: "Dış çekirdek", composition: "Sıvı demir ve nikel; manyetik alan üretir", color: "#d58b58" },
      { name: "İç çekirdek", composition: "Katı demir ve nikel", color: "#f0d29a" },
    ],
    description: "Yüzde 71’i tuzlu suyla kaplı, levha tektoniği ve manyetik alanı olan tek bilinen yaşam dünyası.",
    fact: "23,4° eksen eğikliği mevsimleri oluşturur; manyetosfer güneş rüzgârının büyük bölümünü saptırır.",
    sourceUrl: handbook("earth"),
    factUrl: factSheet("earth"),
    orbitDistanceAu: 1,
    orbitalPeriodDays: 365.2,
    orbitRadius: 8,
    visualRadius: 0.78,
    orbitInclination: 0,
    initialAngle: 4,
  },
  {
    id: "mars",
    name: "Mars",
    englishName: "Mars",
    kind: "terrestrial",
    texture: "data/space/mars.jpg",
    accent: "#e58b62",
    radiusKm: "3.390 km",
    mass: "0,642 × 10²⁴ kg",
    distance: "228 milyon km · 1,524 AU",
    orbitalPeriod: "687 gün",
    rotation: "24,6 saat",
    axialTilt: "25,2°",
    temperature: "Ortalama ≈ −65 °C",
    gravity: "3,7 m/s²",
    moons: "2 · Phobos ve Deimos",
    atmosphere: "Çok ince karbondioksit atmosferi; toz fırtınaları ve kutup buzulları.",
    gases: "Karbondioksit, azot, argon ve eser oksijen",
    layers: [
      { name: "Kabuğu", composition: "Demir açısından zengin bazaltik kaya", color: "#b66c4e" },
      { name: "Manto", composition: "Katı silikat kaya", color: "#825449" },
      { name: "Çekirdek", composition: "Kısmen sıvı demir, nikel ve kükürt", color: "#e0b07c" },
    ],
    description: "Demir oksit (pas) nedeniyle kızıl görünen; Olympus Mons ve Valles Marineris gibi büyük yapılara sahip kayalık gezegen.",
    fact: "Kızıl rengi demir oksitten gelir; iki küçük uydusu Phobos ve Deimos’tur.",
    sourceUrl: handbook("mars"),
    factUrl: factSheet("mars"),
    orbitDistanceAu: 1.524,
    orbitalPeriodDays: 687,
    orbitRadius: 10,
    visualRadius: 0.58,
    orbitInclination: 1.8,
    initialAngle: 5.3,
  },
  {
    id: "jupiter",
    name: "Jüpiter",
    englishName: "Jupiter",
    kind: "gas",
    texture: "data/space/jupiter.jpg",
    accent: "#d9b28c",
    radiusKm: "69.911 km · ortalama",
    mass: "1,898 × 10²⁷ kg",
    distance: "778,5 milyon km · 5,203 AU",
    orbitalPeriod: "4.331 gün · 11,86 yıl",
    rotation: "9,9 saat",
    axialTilt: "3,1°",
    temperature: "Bulut tepesi ortalama ≈ −110 °C",
    gravity: "23,1 m/s²",
    moons: "95 · bilinen uydular",
    atmosphere: "Hidrojen–helyum atmosferi; amonyak bulutları ve dev fırtınalar. Katı yüzeyi yoktur.",
    gases: "Moleküler hidrojen ve helyum; iz amonyak, su ve metan",
    layers: giantLayers(),
    description: "Güneş Sistemi’nin en büyük gezegeni; bantlı atmosferi, hızlı dönüşü ve Büyük Kırmızı Leke’siyle tanınır.",
    fact: "Kütlesi diğer tüm gezegenlerin toplamından daha büyüktür; katı bir yüzeyi yoktur, gazdan sıvıya geçiş olur.",
    sourceUrl: handbook("jupiter"),
    factUrl: factSheet("jupiter"),
    orbitDistanceAu: 5.203,
    orbitalPeriodDays: 4331,
    orbitRadius: 14,
    visualRadius: 1.45,
    orbitInclination: 1.3,
    initialAngle: 1.2,
    ringColor: "#8c8178",
  },
  {
    id: "saturn",
    name: "Satürn",
    englishName: "Saturn",
    kind: "gas",
    texture: "data/space/saturn.jpg",
    ringsTexture: "data/space/saturn-rings.png",
    accent: "#e6d39c",
    radiusKm: "58.232 km · ortalama",
    mass: "568 × 10²⁴ kg",
    distance: "1.432 milyon km · 9,537 AU",
    orbitalPeriod: "10.747 gün · 29,45 yıl",
    rotation: "10,7 saat",
    axialTilt: "26,7°",
    temperature: "Bulut tepesi ortalama ≈ −140 °C",
    gravity: "9,0 m/s²",
    moons: "274 · bilinen uydular",
    atmosphere: "Hidrojen–helyum atmosferi; amonyak bulutları ve sis. Katı yüzeyi yoktur.",
    gases: "Moleküler hidrojen ve helyum; iz amonyak, su ve metan",
    layers: giantLayers(),
    description: "Geniş ve parlak halkalarıyla tanınan gaz devi; halkalar çoğunlukla su buzundan kaya parçacıklarına kadar uzanır.",
    fact: "Ortalama yoğunluğu sudan düşüktür; halkaları esas olarak su buzundan oluşur.",
    sourceUrl: handbook("saturn"),
    factUrl: factSheet("saturn"),
    orbitDistanceAu: 9.537,
    orbitalPeriodDays: 10747,
    orbitRadius: 18,
    visualRadius: 1.3,
    orbitInclination: 2.5,
    initialAngle: 3.5,
    ringColor: "#d9c9a3",
  },
  {
    id: "uranus",
    name: "Uranüs",
    englishName: "Uranus",
    kind: "ice",
    texture: "data/space/uranus.jpg",
    accent: "#9edddd",
    radiusKm: "25.362 km · ortalama",
    mass: "86,8 × 10²⁴ kg",
    distance: "2.867 milyon km · 19,191 AU",
    orbitalPeriod: "30.589 gün · 83,75 yıl",
    rotation: "−17,2 saat · geriye dönük",
    axialTilt: "97,8° · yana yatık",
    temperature: "Ortalama ≈ −195 °C",
    gravity: "8,7 m/s²",
    moons: "28 · bilinen uydular",
    atmosphere: "Hidrojen, helyum ve metan; metan kırmızı ışığı soğurarak mavi-yeşil renk verir.",
    gases: "Hidrojen, helyum ve metan",
    layers: giantLayers(true),
    description: "97,8° eksen eğikliğiyle neredeyse yana yuvarlanarak dönen buz devi; soluk mavi-yeşil görünümü metandan gelir.",
    fact: "Mantodaki ‘buzlar’ günlük anlamdaki buz değil, sıcak ve yoğun su–amonyak–metan akışkanıdır.",
    sourceUrl: handbook("uranus"),
    factUrl: factSheet("uranus"),
    orbitDistanceAu: 19.191,
    orbitalPeriodDays: 30589,
    orbitRadius: 22,
    visualRadius: 0.98,
    orbitInclination: 0.8,
    initialAngle: 5.7,
    ringColor: "#8bb9c4",
  },
  {
    id: "neptune",
    name: "Neptün",
    englishName: "Neptune",
    kind: "ice",
    texture: "data/space/neptune.jpg",
    accent: "#7399ee",
    radiusKm: "24.622 km · ortalama",
    mass: "102 × 10²⁴ kg",
    distance: "4.515 milyon km · 30,07 AU",
    orbitalPeriod: "59.800 gün · 164,8 yıl",
    rotation: "16,1 saat",
    axialTilt: "28,3°",
    temperature: "Ortalama ≈ −200 °C",
    gravity: "11,0 m/s²",
    moons: "16 · bilinen uydular",
    atmosphere: "Hidrojen, helyum ve metan; en hızlı rüzgârlara ve dev fırtınalara sahip olabilir.",
    gases: "Hidrojen, helyum ve metan",
    layers: giantLayers(true),
    description: "Güneş’e en uzak resmi gezegen; derin mavi atmosferi, iç ısısı ve Güneş Sistemi’nin en hızlı rüzgârlarıyla bilinir.",
    fact: "Matematiksel tahminden keşfedilen ilk gezegendir; mavi rengin tam nedeni metandan daha karmaşıktır.",
    sourceUrl: handbook("neptune"),
    factUrl: factSheet("neptune"),
    orbitDistanceAu: 30.07,
    orbitalPeriodDays: 59800,
    orbitRadius: 26,
    visualRadius: 0.96,
    orbitInclination: 1.8,
    initialAngle: 2.8,
    ringColor: "#667fae",
  },
];

export const SOLAR_PLANETS = SOLAR_OBJECTS.filter((object) => object.kind !== "star");

export function solarObjectById(id: string | null): SolarObject | null {
  return SOLAR_OBJECTS.find((object) => object.id === id) ?? null;
}

export function filterSolarObjects(query: string): SolarObject[] {
  const q = query.trim().toLocaleLowerCase("tr");
  if (!q) return SOLAR_OBJECTS;
  return SOLAR_OBJECTS.filter((object) =>
    [object.name, object.englishName, object.kind === "star" ? "yıldız" : object.kind === "terrestrial" ? "kayalık gezegen" : object.kind === "ice" ? "buz devi" : "gaz devi"].some((value) =>
      value.toLocaleLowerCase("tr").includes(q),
    ),
  );
}

export const SOLAR_AXIAL_TILT_DEGREES: Record<string, number> = {
  sun: 7.25,
  mercury: 0.034,
  venus: 177.4,
  earth: 23.4,
  mars: 25.2,
  jupiter: 3.1,
  saturn: 26.7,
  uranus: 97.8,
  neptune: 28.3,
};

export const SOLAR_KIND_LABEL: Record<SolarObjectKind, string> = {
  star: "Yıldız",
  terrestrial: "Kayalık gezegen",
  gas: "Gaz devi",
  ice: "Buz devi",
};
