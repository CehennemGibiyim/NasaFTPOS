/** Offline, temsili gökyüzü kataloğu ve harita yardımcıları. */
export type SkyObjectKind = "galaxy" | "nebula" | "cluster" | "star" | "center";

export type SkyObject = {
  id: string;
  name: string;
  alias?: string;
  kind: SkyObjectKind;
  /** J2000 yaklaşık sağ açıklık, derece. */
  ra: number;
  /** J2000 yaklaşık dik açıklık, derece. */
  dec: number;
  /** Yaklaşık uzaklık, ışık yılı. */
  distanceLy: number;
  constellation: string;
  description: string;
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

/**
 * Küçük bir tanıtım kataloğudur. Koordinatlar ve uzaklıklar yuvarlanmıştır;
 * bilimsel ölçüm veya kesin katalog sorgusu için resmi veritabanı kullanılmalıdır.
 */
export const SKY_OBJECTS: SkyObject[] = [
  {
    id: "andromeda",
    name: "Andromeda Gökadası",
    alias: "M31",
    kind: "galaxy",
    ra: 10.6847,
    dec: 41.2692,
    distanceLy: 2_500_000,
    constellation: "Andromeda",
    description: "Samanyolu'na en yakın büyük sarmal gökadalardan biri; Andromeda takımyıldızında görünür.",
  },
  {
    id: "triangulum",
    name: "Üçgen Gökadası",
    alias: "M33",
    kind: "galaxy",
    ra: 23.462,
    dec: 30.66,
    distanceLy: 2_730_000,
    constellation: "Üçgen",
    description: "Yerel Grup'taki sarmal gökadalardan biri; Andromeda ve Samanyolu'na yakın bir komşu.",
  },
  {
    id: "orion-nebula",
    name: "Avcı Bulutsusu",
    alias: "M42",
    kind: "nebula",
    ra: 83.8208,
    dec: -5.3911,
    distanceLy: 1_344,
    constellation: "Avcı",
    description: "Avcı'nın kılıcındaki yıldız oluşum bölgesi; çıplak gözle görülebilen parlak bir bulutsu.",
  },
  {
    id: "pleiades",
    name: "Ülker",
    alias: "M45",
    kind: "cluster",
    ra: 56.75,
    dec: 24.1167,
    distanceLy: 444,
    constellation: "Boğa",
    description: "Boğa takımyıldızındaki açık yıldız kümesi; 'Yedi Kız Kardeş' olarak da bilinir.",
  },
  {
    id: "crab-nebula",
    name: "Yengeç Bulutsusu",
    alias: "M1",
    kind: "nebula",
    ra: 83.6333,
    dec: 22.0144,
    distanceLy: 6_500,
    constellation: "Boğa",
    description: "Süpernova kalıntısı ve pulsar içeren genişleyen bir bulutsu.",
  },
  {
    id: "whirlpool",
    name: "Girdap Gökadası",
    alias: "M51",
    kind: "galaxy",
    ra: 202.4708,
    dec: 47.1953,
    distanceLy: 23_000_000,
    constellation: "Av Köpekleri",
    description: "Etkileşim hâlindeki bir gökada çifti; belirgin sarmal yapısıyla tanınır.",
  },
  {
    id: "sombrero",
    name: "Sombrero Gökadası",
    alias: "M104",
    kind: "galaxy",
    ra: 189.9958,
    dec: -11.6231,
    distanceLy: 31_000_000,
    constellation: "Başak",
    description: "Geniş toz bandı ve parlak merkezi şişkinliğiyle kenardan görülen bir sarmal gökada.",
  },
  {
    id: "galactic-center",
    name: "Galaksi Merkezi",
    alias: "Sagittarius A*",
    kind: "center",
    ra: 266.405,
    dec: -29.0078,
    distanceLy: 26_000,
    constellation: "Yay",
    description: "Samanyolu'nun merkezi; radyo kaynağı Sagittarius A* ile ilişkilendirilir.",
  },
  {
    id: "sirius",
    name: "Akyıldız",
    alias: "Sirius",
    kind: "star",
    ra: 101.2875,
    dec: -16.7161,
    distanceLy: 8.6,
    constellation: "Büyük Köpek",
    description: "Gece gökyüzünün en parlak yıldızı; Büyük Köpek takımyıldızında yer alır.",
  },
  {
    id: "betelgeuse",
    name: "Betelgeuse",
    alias: "Alpha Orionis",
    kind: "star",
    ra: 88.7917,
    dec: 7.4069,
    distanceLy: 642,
    constellation: "Avcı",
    description: "Avcı'nın omzundaki kırmızı süperdev yıldız.",
  },
  {
    id: "vega",
    name: "Vega",
    alias: "Alpha Lyrae",
    kind: "star",
    ra: 279.2347,
    dec: 38.7836,
    distanceLy: 25,
    constellation: "Çalgı",
    description: "Yaz üçgeninin parlak yıldızlarından biri; Çalgı takımyıldızında bulunur.",
  },
  {
    id: "polaris",
    name: "Kutup Yıldızı",
    alias: "Polaris",
    kind: "star",
    ra: 37.9546,
    dec: 89.2642,
    distanceLy: 433,
    constellation: "Küçük Ayı",
    description: "Kuzey gök kutbuna yakın parlak yıldız; yön bulmada kullanılır.",
  },
  {
    id: "large-magellanic-cloud",
    name: "Büyük Macellan Bulutu",
    alias: "LMC",
    kind: "galaxy",
    ra: 80.8917,
    dec: -69.7561,
    distanceLy: 163_000,
    constellation: "Kılıçbalığı",
    description: "Samanyolu'nun uydusu olan düzensiz gökada; güney gökyüzünde görünür.",
  },
  {
    id: "small-magellanic-cloud",
    name: "Küçük Macellan Bulutu",
    alias: "SMC",
    kind: "galaxy",
    ra: 13.1875,
    dec: -72.8286,
    distanceLy: 200_000,
    constellation: "Tukan",
    description: "Samanyolu'nun yakın uydularından biri; güney gökyüzündeki parlak bir gökada.",
  },
];

export function filterSkyObjects(query: string): SkyObject[] {
  const q = query.trim().toLocaleLowerCase("tr");
  if (!q) return [...SKY_OBJECTS];
  return SKY_OBJECTS.filter((object) =>
    [object.name, object.alias ?? "", object.constellation, KIND_LABEL[object.kind], object.description].some((value) =>
      value.toLocaleLowerCase("tr").includes(q),
    ),
  );
}

/** Equirectangular atlas koordinatı: 1000 × 500 dünya birimi. */
export function skyPosition(ra: number, dec: number): { x: number; y: number } {
  return { x: (ra / 360) * 1000, y: ((90 - dec) / 180) * 500 };
}

export function formatRa(degrees: number): string {
  const total = Math.round(((degrees % 360) + 360) % 360 / 15 * 3600) % (24 * 3600);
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

export function formatDistance(lightYears: number): string {
  if (lightYears < 1000) return `${lightYears.toLocaleString("tr-TR")} ışık yılı`;
  if (lightYears < 1_000_000)
    return `${(lightYears / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} bin ışık yılı`;
  return `${(lightYears / 1_000_000).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} milyon ışık yılı`;
}
