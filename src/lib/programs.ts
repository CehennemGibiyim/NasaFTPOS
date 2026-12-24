/** Tarayıcıda çalışan NASA programlarının kataloğu. */
export type Field = {
  key: string;
  label: string;
  type: "text" | "file" | "out" | "bool" | "select";
  options?: [string, string][];
  def: string;
  hint?: string;
  adv?: boolean;
};
export type Values = Record<string, string>;
export type Program = {
  id: string;
  title: string;
  about: string;
  group: "table" | "image" | "header" | "file" | "sim" | "sys";
  /** arşivdeki kaynak */
  source: string;
  help?: string;
  fields?: Field[];
  build?: (v: Values) => { args: string[]; stdin?: string };
  /** formda gösterilmeyecek (çıktı) parametreleri */
  hide?: RegExp;
  example?: Values;
};

export const GROUPS: Record<Program["group"], string> = {
  sim: "Gözlem planlama ve fizik",
  table: "Tablo işlemleri",
  image: "Görüntü işlemleri",
  header: "Başlık ve denetim",
  file: "Dosya işlemleri",
  sys: "Parametre araçları",
};

export const TABLE = "/FTP/heasarc/hera/sample_files/sample.table.fits";
export const IMAGE = "/FTP/heasarc/hera/sample_files/sample.image.fits";
const HEA = "software/lheasoft/release/src/heatools/";
const CF = "software/fitsio/c/";
const ft = (
  id: string,
  title: string,
  group: Program["group"],
  about: string,
  example?: Values,
  hide?: RegExp,
): Program => ({ id, title, group, about, example, hide, source: `${HEA}${id}/`, help: `${id}.html` });

const file = (def = ""): Field => ({ key: "file", label: "FITS dosyası", type: "file", def });

export const PROGRAMS: Program[] = [
  {
    id: "pimms",
    title: "PIMMS 4.15b",
    group: "sim",
    about:
      "Bir kaynağın akısını, seçtiğiniz uydunun dedektöründe beklenen sayım hızına çevirir. Gözlem önerisi hazırlarken kullanılır.",
    source: "software/tools/",
    fields: [
      {
        key: "model",
        label: "Tayf modeli",
        type: "select",
        def: "pl",
        options: [
          ["pl", "Güç yasası (foton indisi)"],
          ["bb", "Kara cisim (kT, keV)"],
          ["brems", "Frenleme ışıması (kT, keV)"],
          ["plasma", "Sıcak plazma, Güneş bolluğu (kT, keV)"],
        ],
      },
      { key: "param", label: "Foton indisi veya kT", type: "text", def: "1.7" },
      { key: "nh", label: "Yol üstündeki hidrojen, NH (cm⁻²)", type: "text", def: "3e21" },
      { key: "flux", label: "Akı (erg/cm²/s)", type: "text", def: "1e-11" },
      { key: "band", label: "Akının enerji aralığı (keV)", type: "text", def: "2-10" },
      { key: "inst", label: "Uydu ve alet", type: "select", def: "nicer", options: [] },
    ],
    build: (v) => ({
      args: [],
      stdin: [
        v.model === "plasma" ? `model plasma ${v.param} 1.0 ${v.nh}` : `model ${v.model} ${v.param} ${v.nh}`,
        `from flux ergs ${v.band}`,
        `inst ${v.inst}`,
        `go ${v.flux}`,
        "quit",
        "",
      ].join("\n"),
    }),
  },
  {
    id: "viewing",
    title: "Viewing 3.4",
    group: "sim",
    about: "Bir gök koordinatının hangi uydu tarafından hangi tarihlerde gözlenebileceğini hesaplar.",
    source: "software/tools/",
    fields: [
      {
        key: "mission",
        label: "Uydu",
        type: "select",
        def: "xrism",
        options: ["chandra", "nustar", "xmm", "swift", "nicer", "ixpe", "xrism", "hst", "jwst", "ground"].map((m) => [
          m,
          m === "ground" ? "Yer teleskopu" : m.toUpperCase(),
        ]),
      },
      { key: "ra", label: "Sağ açıklık (ss dd sn)", type: "text", def: "05 34 32" },
      { key: "dec", label: "Dik açıklık (dd mm ss)", type: "text", def: "22 00 52" },
      { key: "for", label: "Kaç yıl ileriye", type: "text", def: "1.0" },
    ],
    build: (v) => ({ args: [`mission=${v.mission}`, `for=${v.for}`], stdin: `${v.ra}\n${v.dec}\n\n` }),
  },
  {
    id: "ismabs",
    title: "McCammon soğurma kesitleri",
    group: "sim",
    about:
      "Yıldızlararası gazın X-ışınlarını ne kadar soğurduğunu hesaplar. Fortran işlevleri arşivden, giriş programı bu uygulamadan.",
    source: "software/ism_xsections/mccammon/",
    fields: [
      { key: "emin", label: "En düşük enerji (eV)", type: "text", def: "100" },
      { key: "emax", label: "En yüksek enerji (eV)", type: "text", def: "10000" },
      { key: "n", label: "Satır sayısı", type: "text", def: "200" },
      { key: "nh", label: "Hidrojen sütunu, NH (cm⁻²)", type: "text", def: "1e21" },
      { key: "elements", label: "17 elementi ayrı ayrı yaz", type: "bool", def: "no" },
    ],
    build: (v) => ({ args: Object.entries(v).map(([k, x]) => `${k}=${x}`) }),
  },
  ft("ftlist", "ftlist", "table", "FITS dosyasının bölümlerini, başlığını, sütunlarını veya satırlarını yazar.", {
    infile: TABLE,
    option: "HC",
  }),
  ft(
    "ftstat",
    "ftstat",
    "table",
    "Görüntü veya sütun için en küçük, en büyük, ortalama, ortanca ve sapma değerlerini hesaplar.",
    { infile: IMAGE },
    /^(min|max|mean|median|sigma|sum|xm..|ym..|xcent|ycent|xsigma|ysigma|good|null|clipped|mode.)$/,
  ),
  ft("ftselect", "ftselect", "table", "Koşulu sağlayan satırları yeni dosyaya ayırır.", {
    infile: `${TABLE}[EVENTS]`,
    outfile: "!secilen.fits",
    expression: "PI > 100",
  }),
  ft("ftcalc", "ftcalc", "table", "Sütunlardan yeni sütun hesaplar.", {
    infile: `${TABLE}[EVENTS]`,
    outfile: "!hesap.fits",
    column: "YARICAP",
    expression: "sqrt((X-7680)**2 + (Y-7680)**2)",
  }),
  ft("ftsort", "ftsort", "table", "Tabloyu seçilen sütunlara göre sıralar.", {
    infile: `${TABLE}[EVENTS]`,
    outfile: "!sirali.fits",
    columns: "PHA",
  }),
  ft("ftmerge", "ftmerge", "table", "Aynı yapıdaki tabloları alt alta ekler.", {
    infile: `${TABLE}[EVENTS], ${TABLE}[EVENTS]`,
    outfile: "!birlesik.fits",
  }),
  ft("ftpaste", "ftpaste", "table", "İki tablonun sütunlarını yan yana birleştirir."),
  ft("ftdelrow", "ftdelrow", "table", "Belirtilen satırları siler.", {
    infile: `${TABLE}[EVENTS]`,
    outfile: "!kisa.fits",
    rows: "1-100",
  }),
  ft("ftedit", "ftedit", "table", "Tek bir tablo hücresini değiştirir."),
  ft("ftcreate", "ftcreate", "table", "Düz metinden FITS tablosu üretir."),
  ft("ftcopy", "ftcopy", "image", "Dosya kopyalar; süzgeç ve [bin] ifadesiyle olay listesinden görüntü çıkarır.", {
    infile: `${TABLE}[EVENTS][bin X=::64,Y=::64]`,
    outfile: "!olay_goruntusu.fits",
    copyall: "no",
  }),
  ft("ftpixcalc", "ftpixcalc", "image", "Görüntüler üzerinde piksel piksel hesap yapar.", {
    outfile: "!karekok.fits",
    expr: "sqrt(A)",
    a: IMAGE,
    bitpix: "-32",
  }),
  ft("ftimgcreate", "ftimgcreate", "image", "Metin dosyasındaki sayılardan FITS görüntüsü üretir."),
  {
    id: "imcopy",
    title: "imcopy",
    group: "image",
    about: "Görüntüyü kopyalar; [compress] ekiyle sıkıştırılmış karolara böler.",
    source: CF,
    fields: [
      file(IMAGE),
      { key: "out", label: "Çıktı dosyası", type: "out", def: "!kopya.fits[compress]", hint: "Baştaki ! üzerine yazar." },
    ],
    build: (v) => ({ args: [v.file, v.out] }),
  },
  ft("fthedit", "fthedit", "header", "Başlık anahtar sözcüğü ekler, değiştirir veya siler.", {
    infile: IMAGE,
    keyword: "NOTUM",
    operation: "add",
    value: "Tarayicida duzenlendi",
  }),
  ft("ftkeypar", "ftkeypar", "header", "Bir anahtar sözcüğün değerini okur.", {
    infile: `${TABLE}[EVENTS]`,
    keyword: "TELESCOP",
  }),
  {
    id: "fitsverify",
    title: "fitsverify 4.22",
    group: "header",
    about: "Dosyanın FITS standardına uyup uymadığını denetler, hata ve uyarıları listeler.",
    source: CF,
    fields: [file(TABLE), { key: "l", label: "Tüm başlığı da yaz", type: "bool", def: "no" }],
    build: (v) => ({ args: [...(v.l === "yes" ? ["-l"] : []), v.file] }),
  },
  ft("ftchecksum", "ftchecksum", "header", "Sağlama toplamlarını denetler veya günceller.", { infile: IMAGE }),
  ft("ftdiff", "ftdiff", "header", "İki FITS dosyasının başlık ve veri farklarını yazar.", {
    infile1: TABLE,
    infile2: IMAGE,
  }),
  ft("ftappend", "ftappend", "file", "Bir bölümü başka dosyanın sonuna ekler."),
  ft("ftinsert", "ftinsert", "file", "Bir bölümü başka dosyanın içine yerleştirir."),
  ft("ftdelhdu", "ftdelhdu", "file", "Dosyadan bir bölümü siler.", {
    infile: `${TABLE}[GTI]`,
    outfile: "!gtisiz.fits",
  }),
  {
    id: "fpack",
    title: "fpack",
    group: "file",
    about: "FITS görüntüsünü standart karo sıkıştırmasıyla küçültür (.fz).",
    source: CF,
    fields: [
      file(IMAGE),
      {
        key: "alg",
        label: "Yöntem",
        type: "select",
        def: "-r",
        options: [
          ["-r", "Rice"],
          ["-g -q 0", "GZIP, kayıpsız (ondalıklı görüntüler)"],
          ["-g", "GZIP"],
          ["-h", "Hcompress"],
          ["-p", "PLIO"],
        ],
      },
    ],
    build: (v) => ({ args: [...v.alg.split(" "), "-v", v.file] }),
  },
  {
    id: "funpack",
    title: "funpack",
    group: "file",
    about: "fpack ile sıkıştırılmış .fz dosyasını açar.",
    source: CF,
    fields: [file(), { key: "out", label: "Çıktı dosyası", type: "out", def: "acilmis.fits" }],
    build: (v) => ({ args: ["-O", v.out, v.file] }),
  },
  {
    id: "fitscopy",
    title: "fitscopy",
    group: "file",
    about: "CFITSIO'nun genel kopyalama programı; süzgeç ifadelerini uygular.",
    source: CF,
    fields: [file(`${TABLE}[EVENTS][PHA > 50]`), { key: "out", label: "Çıktı dosyası", type: "out", def: "!suzulmus.fits" }],
    build: (v) => ({ args: [v.file, v.out] }),
  },
  ft("ftmgtime", "ftmgtime", "table", "Birden fazla GTI zaman penceresini (OR/AND ile) birleştirir.", {
    ingtis: `${TABLE}[GTI], ${TABLE}[GTI]`,
    outgti: "!birlesik.gti",
  }),
  ft("ftcmpheap", "ftcmpheap", "file", "CFITSIO önbelleğindeki geçici öbeği temizler."),
  ...(
    [
      ["plist", "Bir ft programının kayıtlı parametrelerini yazar."],
      ["pget", "Tek bir parametrenin değerini okur."],
      ["pset", "Bir parametreye değer atar."],
      ["punlearn", "Parametreleri ilk haline döndürür."],
    ] as const
  ).map(
    ([id, about]): Program => ({
      id,
      title: id,
      about,
      group: "sys",
      source: "software/lheasoft/release/src/heacore/ape/",
      fields: [
        { key: "args", label: "Bağımsız değişkenler", type: "text", def: id === "pget" ? "ftlist option" : id === "pset" ? "ftlist option=H" : "ftlist" },
      ],
      build: (v) => ({ args: v.args.split(/\s+/).filter(Boolean) }),
    }),
  ),
];

export const programOf = (id: string) => PROGRAMS.find((p) => p.id === id);
export const BINARIES: Record<string, string> = Object.fromEntries(
  PROGRAMS.map((p) => [p.id, ["pimms", "viewing", "ismabs", ].includes(p.id) ? p.id : "heatools"]),
);
export const INTERACTIVE = new Set(["pimms", "viewing"]);

const LABELS: Record<string, string> = {
  infile: "Girdi dosyası",
  infile1: "Birinci dosya",
  infile2: "İkinci dosya",
  inhdu: "Eklenecek bölüm",
  pastefile: "Yanına eklenecek tablo",
  outfile: "Çıktı dosyası",
  expression: "İfade",
  expr: "İfade",
  option: "Ne yazılsın",
  column: "Sütun",
  columns: "Sütunlar",
  rows: "Satır aralığı",
  row: "Satır",
  keyword: "Anahtar sözcük",
  operation: "İşlem",
  value: "Değer",
  comment: "Açıklama",
  clobber: "Var olan çıktının üzerine yaz",
  copyall: "Diğer bölümleri de kopyala",
  chatter: "Ayrıntı düzeyi",
  history: "Başlığa HISTORY yaz",
  confirm: "Dosyayı yerinde değiştir",
  datafile: "Veri dosyası",
  cdfile: "Sütun tanım dosyası",
};
const OPTIONS: Record<string, [string, string][]> = {
  "ftlist.option": [
    ["H", "Bölüm özeti"],
    ["HC", "Bölümler ve sütunlar"],
    ["K", "Başlık anahtarları"],
    ["T", "Tablo satırları"],
    ["I", "Görüntü pikselleri"],
  ],
  "fthedit.operation": [
    ["add", "Ekle veya güncelle"],
    ["replace", "Değiştir"],
    ["delete", "Sil"],
    ["deleteall", "Eşleşenlerin tümünü sil"],
  ],
  "ftsort.method": ["heap", "shell", "insert", "merge"].map((m) => [m, m]),
};

/** NASA'nın .par dosyasını form alanlarına çevirir. */
export function parseParFile(p: Program, text: string): { fields: Field[]; outputs: string[] } {
  const fields: Field[] = [];
  const outputs: string[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const c = [...line.matchAll(/\s*(?:"([^"]*)"|([^,]*?))\s*(?:,|$)/g)].map((m) => m[1] ?? m[2] ?? "");
    const [key, type, mode, def, min, , prompt = ""] = c;
    if (!key || key === "mode") continue;
    if (mode === "hl") {
      outputs.push(key);
      continue;
    }
    if (p.hide?.test(key)) continue;
    const opts =
      OPTIONS[`${p.id}.${key}`] ?? (min?.includes("|") ? min.split("|").map((x): [string, string] => [x, x]) : undefined);
    const isOut = key === "outfile";
    fields.push({
      key,
      label: LABELS[key] ?? key,
      hint: prompt.trim(),
      type: type === "b" ? "bool" : opts ? "select" : isOut ? "out" : /^f/.test(type) ? "file" : "text",
      options: opts,
      def: type === "b" ? (/^y/i.test(def) ? "yes" : "no") : def,
      adv: mode === "h" && !(key in (p.example ?? {})),
    });
  }
  return { fields, outputs };
}

export type Package = { title: string; path: string; about: string; state: "runs" | "open" | "native" };

/** Arşivde bulunan yazılım paketleri. state: runs = burada çalışır, open = içi açılıp okunur, native = kendi bilgisayarınız gerekir. */
export const PACKAGES: Package[] = [
  { title: "CFITSIO 4.8.0 kaynak kodu", path: "software/fitsio/c/cfitsio-4.8.0.tar.gz", state: "runs", about: "FITS okuma kütüphanesi. fitsverify, fpack, funpack, fitscopy ve imcopy bundan derlendi." },
  { title: "HEASoft heatools kaynak klasörü", path: "software/lheasoft/release/src/heatools/", state: "runs", about: "ft* araçlarının C kaynağı. 20 tanesi burada kurulu." },
  { title: "PIMMS 4.15b", path: "software/tools/pimms4_15b.tar.gz", state: "runs", about: "Fortran kaynak, etkin alan eğrileri ve plazma modelleri (62 MB)." },
  { title: "Viewing 3.4d", path: "software/tools/viewing3_4d.tar.gz", state: "runs", about: "Gözlenebilirlik hesabı, Fortran kaynak." },
  { title: "McCammon soğurma kesitleri", path: "software/ism_xsections/mccammon/", state: "runs", about: "Fortran işlevleri ve açıklama dosyaları." },
  { title: "Zoo 2.10 arşivleyici", path: "software/zoo/zoo210.tar.Z", state: "open", about: "1990'ların arşivleme programı, C kaynak." },
  { title: "Astro Perl modülleri", path: "heasarc/software/Astro.tar.gz", state: "open", about: "Koordinat ve tarih işlemleri." },
  { title: "HDBtools", path: "heasarc/software/HDBtools.tar.gz", state: "open", about: "HEASARC veritabanı araçları." },
  { title: "HEASARC-TDAT", path: "heasarc/software/HEASARC-TDAT.tar.gz", state: "open", about: "Katalog taşıma biçimi (TDAT) okuyucusu." },
  { title: "DateConverter", path: "heasarc/software/DateConverter.tar.gz", state: "open", about: "Gözlem tarihlerini çeviren araç." },
  { title: "RPS önerisi gönderme paketi", path: "heasarc/software/rps-package.tar.gz", state: "open", about: "Gözlem önerisi formlarının sunucu yazılımı." },
  { title: "W3Browse 7.0", path: "heasarc/software/W3Browse7.0.tar.gz", state: "open", about: "HEASARC'ın web katalog tarayıcısının 2004 sürümü." },
  { title: "ROSAT IDL kütüphanesi", path: "rosat/software/idl/rosat_lib.tar", state: "open", about: "IDL yordamları. Okunabilir, çalıştırmak için IDL gerekir." },
  { title: "w3pimms", path: "software/www/w3pimms.tar.gz", state: "open", about: "PIMMS'in web arayüzünün 2000 tarihli kaynağı." },
  { title: "fviewer 0.5.2", path: "software/conda/noarch/fviewer-0.5.2-pyh4616a5c_0.conda", state: "native", about: "Python tabanlı FITS görüntüleyici; conda ile kurulur." },
  { title: "HEASoft 6.37.1 tam kaynak", path: "software/lheasoft/release/heasoft-6.37.1src.tar.gz", state: "native", about: "916 MB. XSPEC, XSELECT ve görev yazılımlarının tümü. Linux veya macOS gerekir; burada yalnızca başındaki dosyalar açılır." },
  { title: "XSPEC belgeleri ve modelleri", path: "software/xspec/", state: "native", about: "Tayf çözümleme programı. HEASoft içinde gelir, tarayıcıya taşınmadı." },
  { title: "XSTAR", path: "software/plasma_codes/xstar/", state: "native", about: "Fotoiyonlaşmış plazma hesabı. Büyük atom verisi ister." },
  { title: "fv 4.3.1 (Mac)", path: "heasarc/software/fv4.3.1_OS10.x.dmg.gz", state: "native", about: "2006 tarihli Mac OS X uygulaması. Bu masaüstündeki FITS penceresi benzer işi görür." },
];
