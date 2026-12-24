/**
 * Kök klasörlerin elle yazılmış kısa açıklamaları.
 * Yıllar fırlatılış (veya çalışmaya başlama) ve görev sonu içindir; arşivden gelmez.
 */
export type Mission = {
  dir: string;
  name: string;
  about: string;
  start?: number;
  end?: number;
  group: "x" | "gamma" | "other" | "tool";
};

export const GROUP_LABEL = {
  x: "X-ışını",
  gamma: "Gama ışını",
  other: "Diğer gözlem",
  tool: "Yazılım ve ortak alan",
} as const;

export const MISSIONS: Mission[] = [
  { dir: "vela5b", name: "Vela 5B", start: 1969, end: 1979, group: "x", about: "Nükleer deneme gözcüsü; on yıllık X-ışını izleme kaydı bıraktı." },
  { dir: "copernicus", name: "Copernicus (OAO-3)", start: 1972, end: 1981, group: "x", about: "Morötesi teleskopu ve X-ışını dedektörleri taşıyan gözlemevi." },
  { dir: "sas2", name: "SAS-2", start: 1972, end: 1973, group: "gamma", about: "Gama ışını gökyüzünün ilk ayrıntılı haritalarından birini çıkardı." },
  { dir: "ariel5", name: "Ariel V", start: 1974, end: 1980, group: "x", about: "İngiliz-ABD ortak X-ışını gökyüzü taraması." },
  { dir: "sas3", name: "SAS-3", start: 1975, end: 1979, group: "x", about: "X-ışını kaynaklarının konumlarını ve patlamalarını inceledi." },
  { dir: "oso8", name: "OSO-8", start: 1975, end: 1978, group: "x", about: "Güneş gözlemevi; kozmik X-ışını deneyleri de taşıdı." },
  { dir: "cosb", name: "COS-B", start: 1975, end: 1982, group: "gamma", about: "Avrupa'nın gama ışını uydusu." },
  { dir: "heao1", name: "HEAO-1", start: 1977, end: 1979, group: "x", about: "Tüm gökyüzünü X-ışınında tarayan büyük gözlemevi." },
  { dir: "einstein", name: "Einstein (HEAO-2)", start: 1978, end: 1981, group: "x", about: "Güneş dışı gökyüzü için ilk tam görüntüleyici X-ışını teleskopu." },
  { dir: "heao3", name: "HEAO-3", start: 1979, end: 1981, group: "gamma", about: "Gama ışını tayfı ve kozmik ışın ölçümleri." },
  { dir: "exosat", name: "EXOSAT", start: 1983, end: 1986, group: "x", about: "Avrupa'nın X-ışını gözlemevi." },
  { dir: "ginga", name: "Ginga", start: 1987, end: 1991, group: "x", about: "Japon X-ışını uydusu." },
  { dir: "rosat", name: "ROSAT", start: 1990, end: 1999, group: "x", about: "Yumuşak X-ışınında tüm gökyüzü taraması yaptı." },
  { dir: "bbxrt", name: "BBXRT", start: 1990, end: 1990, group: "x", about: "Uzay mekiğinde uçan geniş bantlı X-ışını teleskopu." },
  { dir: "compton", name: "Compton (CGRO)", start: 1991, end: 2000, group: "gamma", about: "NASA'nın Büyük Gözlemevleri'nin gama ışını üyesi." },
  { dir: "euve", name: "EUVE", start: 1992, end: 2001, group: "other", about: "Aşırı morötesi gökyüzü taraması." },
  { dir: "dxs", name: "DXS", start: 1993, end: 1993, group: "x", about: "Mekik üzerinde yaygın X-ışını tayfı deneyi." },
  { dir: "asca", name: "ASCA", start: 1993, end: 2001, group: "x", about: "CCD dedektör kullanan ilk X-ışını uydusu." },
  { dir: "rxte", name: "RXTE", start: 1995, end: 2012, group: "x", about: "X-ışını parlaklığındaki hızlı değişimleri izledi." },
  { dir: "sax", name: "BeppoSAX", start: 1996, end: 2002, group: "x", about: "Gama patlamalarının ardıl ışımasını yakalayan İtalyan-Hollanda uydusu." },
  { dir: "chandra", name: "Chandra", start: 1999, group: "x", about: "Çok keskin görüntüler veren X-ışını gözlemevi." },
  { dir: "xmm", name: "XMM-Newton", start: 1999, group: "x", about: "ESA'nın geniş toplama alanlı X-ışını gözlemevi." },
  { dir: "hete2", name: "HETE-2", start: 2000, group: "gamma", about: "Gama patlamalarını hızla konumlandıran küçük uydu." },
  { dir: "integral", name: "INTEGRAL", start: 2002, end: 2025, group: "gamma", about: "ESA'nın gama ışını gözlemevi." },
  { dir: "swift", name: "Swift", start: 2004, group: "gamma", about: "Gama patlamalarına kendiliğinden dönen çok dalga boylu gözlemevi." },
  { dir: "suzaku", name: "Suzaku", start: 2005, end: 2015, group: "x", about: "Japon-ABD X-ışını uydusu (Astro-E2)." },
  { dir: "agile", name: "AGILE", start: 2007, end: 2024, group: "gamma", about: "İtalyan gama ışını uydusu." },
  { dir: "veritas", name: "VERITAS", start: 2007, group: "gamma", about: "Arizona'da çok yüksek enerjili gama ışını teleskopları." },
  { dir: "fermi", name: "Fermi", start: 2008, group: "gamma", about: "Gama ışını gökyüzünü sürekli tarar; her patlama klasörlenir." },
  { dir: "maxi", name: "MAXI", start: 2009, group: "x", about: "Uluslararası Uzay İstasyonu'nda tüm gökyüzü X-ışını izleyicisi." },
  { dir: "ams02", name: "AMS-02", start: 2011, group: "other", about: "Uzay İstasyonu'ndaki parçacık dedektörü." },
  { dir: "nustar", name: "NuSTAR", start: 2012, group: "x", about: "Yüksek enerjili X-ışınlarını odaklayan ilk uydu teleskopu." },
  { dir: "calet", name: "CALET", start: 2015, group: "other", about: "Uzay İstasyonu'nda kozmik elektron ve gama ışını deneyi." },
  { dir: "lpf", name: "LISA Pathfinder", start: 2015, end: 2017, group: "other", about: "Kütleçekim dalgası gözlemevi için teknoloji denemesi." },
  { dir: "hitomi", name: "Hitomi", start: 2016, end: 2016, group: "x", about: "Kısa ömürlü, çok yüksek tayf çözünürlüklü Japon uydusu." },
  { dir: "nicer", name: "NICER", start: 2017, group: "x", about: "Uzay İstasyonu'ndan nötron yıldızlarını ölçer." },
  { dir: "halosat", name: "HaloSat", start: 2018, end: 2021, group: "x", about: "Samanyolu'nun sıcak halesini ölçen CubeSat." },
  { dir: "srg", name: "SRG", start: 2019, group: "x", about: "Spektrum-Röntgen-Gama; arşivde bu göreve ayrılmış alan." },
  { dir: "ixpe", name: "IXPE", start: 2021, group: "x", about: "X-ışınlarının kutuplanmasını ölçer." },
  { dir: "glowbug", name: "Glowbug", start: 2023, group: "gamma", about: "Uzay İstasyonu'nda gama patlaması deneyi." },
  { dir: "xrism", name: "XRISM", start: 2023, group: "x", about: "Yüksek çözünürlüklü X-ışını tayfı alan Japon-ABD-Avrupa görevi." },
  { dir: "burstcube", name: "BurstCube", start: 2024, end: 2024, group: "gamma", about: "Kısa gama patlamalarını arayan CubeSat." },
  { dir: "blackcat", name: "BlackCAT", group: "x", about: "X-ışını geçici olaylarını arayan CubeSat." },
  { dir: "cosi", name: "COSI", group: "gamma", about: "Yumuşak gama ışını tayfı ve görüntüleme görevi." },
  { dir: "starburst", name: "StarBurst", group: "gamma", about: "Kısa gama patlamalarına odaklanan küçük uydu projesi." },
  { dir: "pueo", name: "PUEO", group: "other", about: "Antarktika üzerinde nötrino arayan balon deneyi." },
  { dir: "xlcalibur", name: "XL-Calibur", group: "x", about: "X-ışını kutuplanması ölçen balon teleskopu." },
  { dir: "xqc", name: "XQC", group: "x", about: "Yaygın X-ışını ışımasını ölçen sonda roketi deneyi." },
  { dir: "arcus", name: "Arcus", group: "x", about: "X-ışını tayfı için önerilen görev tasarımı." },
  { dir: "conx", name: "Constellation-X", group: "x", about: "Hayata geçmeyen X-ışını gözlemevi tasarımı." },
  { dir: "xrayback", name: "X-ışını arka plan haritaları", group: "x", about: "HEAO-1, SAS-3 ve Wisconsin gökyüzü haritaları." },
  { dir: "caldb", name: "Kalibrasyon veritabanı", group: "tool", about: "Aletlerin ölçüm düzeltme dosyaları (CALDB)." },
  { dir: "software", name: "Yazılımlar", group: "tool", about: "HEASoft, FTOOLS ve CFITSIO gibi çözümleme araçları." },
  { dir: "heasarc", name: "HEASARC ortak alanı", group: "tool", about: "Katalog dökümleri, örnek dosyalar ve sorgu araçları." },
  { dir: "fits_info", name: "FITS belgeleri", group: "tool", about: "FITS dosya biçimiyle ilgili kaynaklar." },
];

export const missionOf = (dir: string) => MISSIONS.find((m) => m.dir === dir);

export type Collection = {
  id: string;
  title: string;
  path: string;
  about: string;
  /** listelenen dosyalar */
  match: RegExp;
  /** küçük resimden asıl dosyaya geçiş */
  full?: (name: string) => string;
  /** patlama klasörlerinden görsel üretir */
  bursts?: boolean;
  perPage: number;
};

export const burstImage = (dir: string) => `quicklook/glg_lc_all_${dir}.gif`;
export const burstPath = (year: number) => `fermi/data/gbm/triggers/${year}/`;

export const COLLECTIONS: Collection[] = [
  {
    id: "maxi",
    title: "MAXI gökyüzü haritaları",
    path: "maxi/data/allskymaps/ssc2years/",
    about: "Uzay İstasyonu'ndan iki yılda çıkarılan tüm gökyüzü haritaları.",
    match: /(?<!_lrg)\.png$/,
    full: (n) => n.replace(/\.png$/, "_lrg.png"),
    perPage: 12,
  },
  {
    id: "gbm",
    title: "Fermi patlamaları",
    path: burstPath(new Date().getUTCFullYear()),
    about: "Bu yılın gama ışını tetikleri, en yenisi başta. Her görsel 12 dedektörün ışık eğrisi.",
    match: /^bn\d+$/,
    bursts: true,
    perPage: 8,
  },
  {
    id: "wisconsin",
    title: "Wisconsin gökyüzü (FITS)",
    path: "xrayback/wisconsin/",
    about: "Roketle ölçülen yumuşak X-ışını haritaları. Ham FITS verisinden burada boyanır.",
    match: /\.fits$/,
    perPage: 8,
  },
  {
    id: "rosat",
    title: "ROSAT HRI (FITS)",
    path: "rosat/data/hri/images/fits/",
    about: "ROSAT'ın yüksek çözünürlüklü kamerası. Ham FITS verisinden burada boyanır.",
    match: /_img\.fits$/,
    perPage: 6,
  },
  {
    id: "hri",
    title: "Einstein HRI",
    path: "einstein/data/hri/imag_gif/",
    about: "1978-1981 arası yüksek çözünürlüklü X-ışını görüntüleri.",
    match: /\.gif$/,
    perPage: 6,
  },
  {
    id: "ipc",
    title: "Einstein IPC",
    path: "einstein/data/ipc/imag_gif/",
    about: "Einstein'ın geniş alanlı kamerasından binlerce gözlem.",
    match: /\.gif$/,
    perPage: 6,
  },
  {
    id: "asca",
    title: "ASCA kaynakları",
    path: "asca/data/ascasis/",
    about: "ASCA SIS kamerasının kaynak görüntüleri; b, h, s harfleri dosya adındaki enerji bandını gösterir.",
    match: /\.gif$/,
    perPage: 12,
  },
];
