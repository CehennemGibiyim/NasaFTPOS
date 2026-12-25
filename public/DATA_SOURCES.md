# Veri ve lisans notları

## NASA Bilim offline snapshot’ı

**NASA Bilim** penceresi, Harita’dan ayrı olarak beş NASA Science Mission Directorate alanında görev ve veri altyapısı keşfi sunar. Snapshot sürümü `2026-12-24-provenance.1`, üretim tarihi `2026-12-24` ve kapsamı `curated-research-snapshot` olarak işaretlenmiştir. **53 görev ve 48 merkez kaydı tam NASA kataloğu değildir**; NASA’nın A–Z endeksi insanlı uçuş, teknoloji ve uluslararası görevleri de içerebildiği için otomatik olarak eksiksiz sayılmaz.

Offline veri iki birebir kopya hâlinde bulunur:

- `src/data/nasa/catalog.json` — uygulama derlemesine gömülü kaynak snapshot
- `public/data/nasa/catalog.json` — statik dağıtım kopyası

Her görevde `domains`, `status`, `period`, `agency`, isteğe bağlı `partner`, `destination`, `centerIds`, `url` ve `sourceIds`; her merkezde `operator`, `location`, `kind`, `dataTypes`, `url` ve `sourceIds` alanları vardır. `sourceIds`, aşağıdaki resmî kaynak kayıtlarına bağlanır. Durum `unknown` olan kayıtlarda işletme durumu canlı doğrulanmamıştır; snapshot gerçek zamanlı telemetry değildir.

### Araştırma kaynakları

Aşağıdaki sayfalar 2026-12-24 tarihinde araştırma için okundu. Sayfaların dinamik içerikleri ve görev durumları değişebilir; bağlantılar resmî referans olarak korunur.

- [NASA Science — All Science Missions](https://science.nasa.gov/science-missions/): beş bilim alanındaki görev indeksi ve öne çıkan görevler.
- [NASA — A–Z of NASA Missions](https://www.nasa.gov/a-to-z-of-nasa-missions/): geniş görev endeksi; kapsamı bilim alanlarıyla sınırlı değildir.
- [NASA — Data by Subject](https://www.nasa.gov/nasa-data-by-subject/): disipline göre arşivler, merkezler ve NASA genel veri portalları.
- [NASA Astrophysics — Data](https://science.nasa.gov/astrophysics/data/): HEASARC/LAMBDA, IRSA, MAST, ADS, NEA, NED ve SIMBAD.
- [HEASARC — High Energy Astrophysics Missions](https://heasarc.gsfc.nasa.gov/docs/heasarc/missions/allmissions.html): yüksek enerjili astrofizik görevlerinin ayrı resmî listesi.
- [NASA EOSDIS](https://www.earthdata.nasa.gov/about/esdis/eosdis): Dünya bilimi için dağıtık arşiv ve DAAC mimarisi.
- [NSSDCA Master Catalog](https://nssdc.gsfc.nasa.gov/nmc/): uzay bilimi görevleri, deneyleri ve veri koleksiyonları.
- [NASA Planetary Data System](https://pds.nasa.gov/): gezegen bilimi verilerinin dağıtık düğümlerle korunması.
- [NASA Open Science Data Repository](https://osdr.nasa.gov/): biyoloji ve fizik deneylerine ait metadata ve veri deposu.
- [NASA SMD — Vision](https://science.nasa.gov/about-us/smd-vision/): Earth Science, Planetary Science, Heliophysics, Astrophysics ve Biological and Physical Sciences beş bilimsel öncelik alanıdır.
- [NASA Open Data — CKAN package_search](https://data.nasa.gov/api/3/action/package_search): kullanıcı başlatımlı canlı dataset metadata araması; evrensel görev API’si değildir.

### Canlı ve offline davranış

Uygulama açıldığında veya NASA Bilim sekmeleri arasında geçiş yapılırken bu snapshot için ağ isteği yapılmaz. **Canlı dataset ara** düğmesi ancak kullanıcı tarafından tetiklendiğinde `https://data.nasa.gov/api/3/action/package_search?q=...&rows=12` isteği gönderir. Yanıt, görev listesi değil dataset metadata kayıtlarıdır. Doğrudan istek başarısız olursa mevcut NASA erişim katmanının CORS yedekleri yalnızca bu kullanıcı isteği sırasında denenebilir; sorgu metni ilgili hizmetlere iletilebilir. CORS, ağ veya HTTP hatasında kullanıcıya hata ve aranan terime uyan offline görev/merkez eşleşmeleri gösterilir.

Snapshot’ın referans bütünlüğü, iki JSON kopyasının eşitliği, Türkçe ve aksanlardan bağımsız arama ve CKAN çözümlemesi `npm test` komutuyla doğrulanır. Testler ağ erişimi gerektirmez.

### Yerel medya ve provenance

**Yerel medya** sekmesi beş katalog kaydını yalnızca paketlenmiş yerel dosyalarla sunar: Hubble yörünge fotoğrafı, Webb alt sistemleri şeması, PIA25735 işaretli Perseverance selfie’si, Terra enstrüman şeması ve PIA26528 Perseverance toz şeytanı animasyonu. Türkçe ve aksanlardan bağımsız arama ile görev filtresi desteklenir; görev detayındaki medya bağlantıları ilgili kaydı doğrudan açar. Görüntüler mevcut yerel görüntü laboratuvarında açılabilir; video yerel MP4/WebM kaynaklarıyla oynatılır, mevcut kare PNG olarak indirilebilir. Dış URL’ler oynatıcı kaynağı değildir; resmî kaynak sayfası ve gerektiğinde açıkça işaretli indirme ayna olarak gösterilir.

**Denetim durumu (2026-12-24):** Her medya kaydında `provenanceStatus`, `licenseStatus` ve `provenanceNote` alanları bulunur. `official-page-verified`, resmî kaynak sayfasının ve görsel bağlantısının kontrol edildiğini; `mirror-derived`, yerel dosyanın üçüncü taraf bir ayna üzerinden edinilen türev olduğunu gösterir. `nasa-guidelines`, [NASA Images and Media yönergesinin](https://www.nasa.gov/nasa-brand-center/images-and-media/) incelendiğini; `unverified-mirror`, ayna lisansı ve üçüncü taraf haklarının ayrıca incelenmesi gerektiğini belirtir. Bu alanlar hukuki lisans onayı veya resmî binary ile byte-level eşitlik iddiası değildir.

- **Hubble:** [NASA Science — About Hubble](https://science.nasa.gov/mission/hubble/overview/about-hubble/), kredi `NASA`; resmî sayfa ve WebP görsel bağlantısı kontrol edildi. Yerel JPEG ve thumbnail türevdir; resmî binary ile byte-level eşleşme iddia edilmez.
- **Webb:** [NASA Science — Webb Overview](https://science.nasa.gov/mission/webb/about-overview/), kredi `NASA`; resmî sayfa ve etiketli `webb-observatory` görsel bağlantısı kontrol edildi. Yerel JPEG ve thumbnail türevdir.
- **Perseverance görüntü:** [NASA Science — PIA25735](https://science.nasa.gov/photojournal/annotated-version-of-perseverance-selfie-with-sample-tubes/), kredi `NASA/JPL-Caltech/MSSS`; resmî sayfa, WATSON tarihi ve JPEG bağlantısı kontrol edildi. Three Forks sample depot’taki işaretli selfie’nin yerel 1024×957 rendition’ıdır.
- **Terra:** [NASA Earthdata — Terra: Five Instruments](https://www.earthdata.nasa.gov/news/feature-articles/terra-five-instruments-one-monumental-data-record), kredi `NASA image / NASA Earthdata`; resmî sayfa ve `terra_instruments.jpg` bağlantısı kontrol edildi. Yerel 500×375 JPEG ve thumbnail türevdir.
- **Perseverance video:** [NASA Science — PIA26528](https://science.nasa.gov/photojournal/perserverance-captures-crater-rim-dust-devil-eating-its-own/), kredi `NASA/JPL-Caltech/SSI`. Resmî sayfa 21 kare, 1280×240 animasyon ve GIF indirme bağlantısını doğrular. Yerel kaynak GIF, [Wikimedia Commons PIA26528 kopyasından](https://commons.wikimedia.org/wiki/File:PIA26528-Mars-PerseveranceRover-DustDevil-Animation-20250125.gif) edinilmiştir; Commons kaydı dosyayı NASA/JPL-Caltech/SSI kaynağı ve PIA26528 olarak etiketler. **Ayna lisansı ve resmî NASA binary’siyle byte-level karşılaştırma doğrulanamadı.** Yerel H.264 MP4 ve VP9 WebM, 30 fps olarak bu Commons kopyasından üretilmiş türevlerdir; poster ilk çerçevedir.

**Terra durum denetimi:** [NASA Science — NASA’s Terra Mission to End](https://science.nasa.gov/blogs/science-news/2026/11/17/nasas-terra-mission-to-end/) ve [NASA Earthdata — New Terra Observations Ended on December 1, 2026](https://www.earthdata.nasa.gov/data/alerts-outages/new-terra-observations-ended-december-1-2026) resmî duyurularına göre yeni bilim verisi alımı 1 Aralık 2026’da sona erdi; tarihi veri ürünleri erişilebilir kalır. Duyuruda tüm sistemlerin Ocak 2027’de kapatılmasının planlandığı belirtilir; snapshot tarihi itibarıyla sonraki kapatma ayrıca doğrulanmalıdır. Bu not canlı telemetry değildir.

Genel kullanım için [NASA Images and Media yönergeleri](https://www.nasa.gov/nasa-brand-center/images-and-media/) geçerlidir. Yönerge, NASA içeriğinin ABD’de eğitim/bilgilendirme amaçlı kullanımında genel izin ve kaynak atfı beklediğini; üçüncü taraf telif haklı içeriklerde hak sahibinin ayrıca incelenmesi gerektiğini belirtir. NASA kimliği, logotipi ve tanımlayıcıları ayrıca kısıtlanabilir; NASA onayı veya desteği ima edilmemelidir. Her dosyanın rolü, yerel yolu, byte sayısı, SHA-256 değeri, kaynak metadata’sı ve denetim alanları `public/data/nasa/media/manifest.json` içinde tutulur. Medya testleri katalog–manifest referanslarını, gerçek dosya checksum’larını, denetim alanlarının eşleşmesini ve dış URL’lerin oynatıcı kaynağı olarak reddedildiğini ağ istemeden kontrol eder.

## Harita veri ve lisans notları

Bu dosya, **Harita** penceresindeki **2B Atlas**, **3B Samanyolu**, **Güneş Sistemi**, **Gezegen Küreleri** ve **Galaksi Yüzeyi** sekmesinde kullanılan katalogların, dokuların, sayısal referansların ve görsellerin kaynaklarını, pinned sürümlerini ve yapılan değişiklikleri açıklar. Beş görünüm aynı Harita penceresinde bulunur; FITS araçları bu notun kapsamı dışındadır.

## Özet

- **HYG v4.1** — yıldız koordinatları, uzaklıklar, parlaklık ve spektral bilgiler. Lisans: **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**.
- **OpenNGC** — NGC/IC ve addendum deep-sky kayıtları. Lisans: **CC BY-SA 4.0**.
- **three.js 0.188.0** — WebGL render motoru. Lisans: **MIT**.
- **Solar System Scope Güneş, gezegen ve uydu dokuları** — Güneş, Earth day/night/cloud, Ay, sekiz gezegen ve Venüs atmosfer haritası. Lisans: **CC BY 4.0**; resmi kaynak sayfasında belirtilmiştir.
- **Güneş Sistemi sayısal referansları** — NASA Planetary Fact Sheet ve Solar System Scope Spacepedia handbook. Eğitim amaçlı yaklaşıktır; canlı efemeris değildir.
- **ESO Samanyolu ve NOIRLab Andromeda görselleri** — galaksi yüzeyi incelemesi. Lisans: **CC BY 4.0**; resmi genel kullanım koşullarıyla doğrulanmıştır. Samanyolu görseli sanatçı izlenimidir.
- Üretilen `src/data/map/*.json` alt kümeleri ve bu alt kümelerdeki değişiklikler **CC BY-SA 4.0** altında dağıtılır. Aynı lisansı ve aşağıdaki atıfları koruyun; lisans metni `LICENSES/CC-BY-SA-4.0.txt` içinde bulunur.
- galaxymap.net'in kaynağı veya resmi açık lisanslı bir deposu doğrulanmadı. Bu çalışmada galaxymap.net kodu, görseli veya diğer varlıkları kullanılmadı.

## HYG v4.1

- Proje: David Nash / Astronomy Nexus, [HYG-Database](https://github.com/astronexus/HYG-Database)
- Pinned commit: [`c7f7f883fe678cc7680169a50ccd7dcc49b060ce`](https://github.com/astronexus/HYG-Database/tree/c7f7f883fe678cc7680169a50ccd7dcc49b060ce)
- Kaynak dosya: `hyg/CURRENT/hygdata_v41.csv`
- Kaynak SHA-256: `d9f69fd86bbf90a4e4d52b4c5c53eacfa6dfc0bfdef85bfd94f095e0bebe4ebd`
- Lisans: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- Kaynak notu: HYG, Hipparcos, Yale Bright Star ve Gliese kataloğu verilerini birleştirir. Ayrıntılar için upstream `hyg/README.md` dosyasına bakın.

**Yapılan değişiklikler:** HYG sağ açıklık alanı saat cinsindendir; dereceye (`saat × 15`) çevrilmiştir. `dist` parsek olarak korunmuş ve ayrıca ışın yılına (`parsek × 3.261563777`) çevrilmiştir. Adlandırılmış, yakın ve parlak yıldızlardan deterministik bir alt küme seçilmiştir. Türkçe tanıtım adları sunum amaçlıdır; orijinal adlar ve katalog kimlikleri arama metninde korunmuştur. Güneş kaydı haritanın referans noktasıdır.

## OpenNGC

- Proje: Mattia Verga ve katkıda bulunanlar, [OpenNGC](https://github.com/mattiaverga/OpenNGC)
- Pinned commit: [`d839b002484f4de9b3c3ead060df2bf12bc1e072`](https://github.com/mattiaverga/OpenNGC/tree/d839b002484f4de9b3c3ead060df2bf12bc1e072)
- Kaynak dosyalar: `database_files/NGC.csv` ve `database_files/addendum.csv`
- `NGC.csv` SHA-256: `e78523ee0cf278d6e6baa74ea967b2e128f5a4567912d7be56620f860b93f63c`
- `addendum.csv` SHA-256: `c93f983dda6780b76b7b2e9271a856a892627710148a982ee98101a54c642fdd`
- Lisans: [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
- OpenNGC; NASA/IPAC Extragalactic Database (NED), HyperLEDA, SIMBAD, HEASARC ve Harold Corwin'in NGC/IC konum/not çalışmalarından yararlanır. Upstream README ve `NGC_guide.txt` dosyalarındaki kaynak kodları her kayıtta korunmuştur.

**Yapılan değişiklikler:** sexagesimal RA/Dec değerleri dereceye çevrilmiştir. Messier, ortak adı olan ve parlak (`V` veya `B` ≤ 9) nesnelerden deterministik bir alt küme seçilmiştir; türler gökada, bulutsu ve yıldız kümesi olarak gruplanmıştır. Mesafe şu kurallarla işlenir:

1. Gökada dışındaki nesnelerde pozitif ve makul parallax varsa `1000 / parallax` parsek olarak türetilir ve `distanceMethod: "parallax"` olarak işaretlenir.
2. Gökadalarda önplan yıldızının parallax'ı gökadanın mesafesi olarak **kullanılmaz**.
3. Yalnızca `redshift ≥ 0.003` olan gökadalarda `c × redshift / H0` ile tahmin yapılır (`H0 = 70 km/s/Mpc`) ve `distanceMethod: "redshift"` olarak işaretlenir. Bu bir doğrudan mesafe ölçümü değildir.
4. Diğer kayıtlarda mesafe `null` bırakılır. 3B görünümde bu nesneler gerçek bir 3B konuma değil, **gökyüzü yönü küresine** yerleştirilir. Arayüzde "Yön yalnızca · mesafe bilinmiyor" yazdırılır.

Bilinen deep-sky mesafeleri tek sahnede kullanılabilir olsun diye yarıçapı `35 × log10(1 + distancePc / 100)` ile sıkıştırılır. Bu yalnızca render ölçeğidir; JSON'daki `distancePc` ve `distanceLy` değerleri değiştirilmez. Yıldızlar doğrusal `0.1` sahne birimi/parsek ölçeğini kullanır. Mesafe bilinmeyen kayıtlar dış yön küresinde kalır ve uydurulmuş uzaklık almaz.

## Üretilen JSON checksum'ları

- `src/data/map/stars.json`: `d2d638b11ddf8b109a1b576e120d8d58f037c828fd50230eecba689a2bda5060`
- `src/data/map/structures.json`: `1e8dadfbccd058949c647dc426684f36f546a21be0e9354f55253723e89ae123`
- `src/data/map/manifest.json`: `582dad01b7327d657b7ad09d667aff2a917e8aad5da44afbe241973f1a3c9149`

## Güneş Sistemi, Gezegen Küreleri ve Galaksi Yüzeyi varlıkları

### Güneş ve gezegen dokuları

- Kaynak: [Solar System Scope](https://www.solarsystemscope.com/textures/) — Sun, Earth day/night/cloud maps, Moon, Mercury, Venus surface and atmosphere, Mars, Jupiter, Saturn and rings, Uranus and Neptune.
- Lisans: [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/); tam metin `LICENSES/CC-BY-4.0.txt` içinde bulunur. Resmi [Solar System Scope texture sayfası](https://www.solarsystemscope.com/textures/) “Distributed under Attribution 4.0 International license” ifadesini içerir; doğrulama tarihi 2026-12-24.
- Pinned redistributor: [`ryh842487118-bot/orbit`](https://github.com/ryh842487118-bot/orbit/tree/fb2316a8e679244b594e4679d9448937964967ad), commit `fb2316a8e679244b594e4679d9448937964967ad`.
- Yerel dosyalar `public/data/space/` altındadır. Her dosyanın boyutunu, SHA-256 değerini ve özgün indirme URL'sini `public/data/space/manifest.json` içinde bulabilirsiniz.
- **Değişiklikler:** Kaynak manifestindeki byte'lar değiştirilmeden kopyalanmış ve yerel dosya adları sadeleştirilmiştir. NasaFTPOS yalnızca Güneş Sistemi/küre geometrisi, ışık, shader ve kamera katmanları ekler; özgün görüntüyü yeniden üretmez.
- Kaynak notu: Dokular NASA yükseklik ve görüntü verilerinden türetilmiştir; renkler ayarlanmış olabilir ve eşlenmemiş bölgelerde uygun yapay arazi bulunabilir. Bunlar ham uzay aracı fotoğrafları değil, görsel rekonstrüksiyon haritalarıdır.

### Güneş Sistemi eğitim verisi

- Sayısal referans: [NASA Planetary Fact Sheet](https://nssdc.gsfc.nasa.gov/planetary/factsheet/), gezegenler için ilgili fact sheet sayfaları ve Güneş için [NASA Sun facts](https://science.nasa.gov/sun/facts/). Yarıçap, kütle, uzaklık, yörünge/dönüş süresi, sıcaklık, gravite ve uydu sayıları bu referanslara dayanır; sayıların gösterim biçimi Türkçe metne çevrilmiştir.
- Yapı ve atmosfer notları: [Solar System Scope Spacepedia handbook](https://www.solarsystemscope.com/spacepedia). Kayaç gezegenlerin silikat manto/ demir-nikel çekirdekleri, gaz devlerinin hidrojen-helyum atmosferleri ve buz devlerinin su-amonyak-metan mantoları şematik olarak açıklanır.
- Modeldeki yörünge yarıçapları ve cisim boyutları tek ekranda gösterilebilsin diye **görsel olarak sıkıştırılmıştır**. Gerçek değerler bilgi panelindedir. Animasyon efemeris değildir; iç yapı diyagramı ölçekli değildir.

### Galaksi görselleri

- Resmi genel kullanım koşulları: [ESO Copyright Notice](https://www.eso.org/public/outreach/copyright/) ve [NOIRLab Usage of images, videos and web texts](https://noirlab.edu/public/copyright/). Her iki sayfa, aksi özellikle belirtilmediği sürece genel görselleri **CC BY 4.0** altında değerlendirir; ilgili `eso1339g` ve `noao-m31` görüntü sayfalarında ayrıca farklı bir lisans notu bulunmadığı 2026-12-24 tarihinde kontrol edilmiştir. Atıflar ve yapılan değişiklikler korunmalıdır.
- **Samanyolu:** NASA/JPL-Caltech/ESO/R. Hurt, [ESO eso1339g](https://www.eso.org/public/images/eso1339g/), **CC BY 4.0**. Bu bir sanatçı izlenimi haritasıdır; Samanyolu'nun içinde bulunduğumuz için doğrudan bir fotoğrafı yoktur. Pinned redistributor: [`senjumomo/Astro-WebXR`](https://github.com/senjumomo/Astro-WebXR/tree/792b9c8329691e7f86b2a8308e3ae6be87ba44cb), commit `792b9c8329691e7f86b2a8308e3ae6be87ba44cb`.
- **Andromeda Gökadası:** T.A. Rector & B.A. Wolpa / NOIRLab / NSF / AURA, [NOIRLab noao-m31](https://noirlab.edu/public/images/noao-m31/), **CC BY 4.0**. Upstream sürümde görüntü döndürülüp kırpılmış, önplan Samanyolu yıldızları kaldırılmış ve M32/M110 ayrı sprite'lar olarak ayrılmıştır; pinned redistributor dosyası bu değişiklikleri taşır. Aynı pinned `Astro-WebXR` commit'i kullanılır.
- Her iki görsel de `public/data/space/` altında offline olarak paketlenir. Galaksi yüzeyi görünümü katalog koordinatlarını uydurulmuş piksel konumlarına çevirmez; mevcut HYG/OpenNGC atlası ayrı bilimsel katalog görünümü olarak korunur.

### Eğitim verisi ve şehir listesi

Güneş Sistemi ve gezegen yarıçapı, kütle, gün/yıl süresi, uydu ve mesafe alanları eğitim amaçlı yaklaşıktır; efemeris veya canlı astronomi verisi değildir. Earth şehirleri küçük, offline bir gazeteci listesidir; tam şehir veritabanı değildir. Galaksi görselindeki sanatçı izlenimi uyarısı arayüzde de gösterilir.

## three.js

- Sürüm: **0.188.0** (`package.json` ve `package-lock.json` ile pinned)
- Proje: [three.js](https://github.com/mrdoob/three.js)
- Lisans: [MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE); telif ve izin metni `LICENSES/three-MIT.txt` içinde bulunur.

## Koordinat referansı

Galaktik düzlem ızgarası için J2000 kuzey galaktik kutbu `(RA 192.85948°, Dec 27.12825°)` ve galaksi merkezi yönü `(RA 266.4051°, Dec −28.9362°)` kullanılmaktadır. Bu yalnızca bir yön referansıdır; Samanyolu'nun bütün yıldızlarının katalog konumlarını içermez. Referans: [Galactic coordinate system](https://en.wikipedia.org/wiki/Galactic_coordinate_system) ve upstream astronomi koordinat tanımları.

## Üretim ve offline çalışma

`scripts/build-sky-map-data.py` betiği, yukarıdaki pinned CSV dosyalarından JSON alt kümelerini üretir. JSON dosyaları `src/data/map/` altında uygulamaya gömülüdür; `public/data/map/` altında da statik kopya olarak bulunur. Güneş Sistemi, gezegen ve galaksi görselleri `public/data/space/` altındadır; `public/data/space/manifest.json` dosyası kaynak ve checksum bilgilerini taşır. Çalışma zamanı harici katalog API'si, CORS proxy, dokü sunucusu veya galaxymap.net erişimi gerektirmez.

Yeniden üretmek için:

```bash
python3 scripts/build-sky-map-data.py \
  --hyg /path/to/hygdata_v41.csv \
  --openngc /path/to/NGC.csv \
  --openngc-addendum /path/to/addendum.csv \
  --output src/data/map
```

Üretimden sonra `src/data/map/*.json` dosyalarını `public/data/map/` klasörüne kopyalayın ve `DATA_SOURCES.md` içindeki SHA-256 değerlerini güncelleyin.
