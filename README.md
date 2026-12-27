# NasaFTPOS

NasaFTPOS, NASA HEASARC FTP arşivini tarayıcıda gezen; FITS dosyalarını inceleyen, düzenleyen ve seçili NASA araçlarını yerel olarak çalıştıran statik bir masaüstü benzeri web uygulamasıdır. Ayrı **NASA Bilim** penceresi, beş bilimsel alanda görev ve veri merkezi keşfi sağlar. Sunucu, veritabanı veya NASA sunucusunda kod çalıştırma gerektirmez.

> **Önemli:** Bu, NASA'nın resmi bir ürünü değildir. Yerleşik arşiv ve paketler tam HEASARC dağıtımı değil; çevrimdışı gezinme ve uygulama akışlarını göstermek için hazırlanmış küçük demo içeriklerdir. **NASA Bilim** snapshot’ı da resmî kaynaklardan derlenmiş, kapsamının eksiksiz olduğu kanıtlanmamış bir araştırma koleksiyonudur; NASA’nın tam görev listesi veya gerçek zamanlı durum servisi değildir.

## Canlı site

[GitHub Pages üzerindeki NasaFTPOS](https://cehennemgibiyim.github.io/NasaFTPOS/)

## Özellikler

- HEASARC benzeri klasör ve dosya gezintisi; yerleşik arşiv ve canlı arşiv seçenekleri
- **NASA Bilim (ayrı pencere):** beş SMD bilim alanında 53 görev ve 48 arşiv/operasyon/portalı; Türkçe arama, filtreler ve resmî kaynak bağlantıları
- NASA Bilim için sürümlü offline JSON snapshot’ı; açık butonla NASA Open Data dataset metadata araması ve hata durumunda offline fallback
- **Yerel medya çalışma alanı:** dört yerel NASA görseli, Türkçe arama/görev filtresi, görev detayından doğrudan açma, görüntü laboratuvarı ve PIA26528 animasyonunun yerel MP4/WebM oynatıcı; provenance ve checksum manifestosu
- FITS görüntü ve tablo görüntüleme, başlık inceleme ve çoklu HDU desteği
- Süzme, hesaplama, sıralama, birleştirme ve başlık/sağlama toplamı işlemleri
- Yerel sanal disk ve tarayıcı içi kalıcı depolama
- PIMMS, Viewing, McCammon hesaplamaları ve seçili `ft*`/CFITSIO araçları
- Satır bazlı, çok karolu, kayıpsız **GZIP_1** ile `fpack` / `funpack`
- 2B gökyüzü atlası ve Three.js/WebGL 3B Samanyolu haritası (HYG v4.1 + OpenNGC offline katalog, arama, nesne detayları, pan/zoom ve kamera kontrolleri)
- **Güneş Sistemi:** merkezdeki Güneş, sekiz gezegenin yörüngeleri, offline doku haritaları, atmosfer/bulut/halka katmanları, Dünya gece ışıkları, simülasyon ve şematik iç yapı bilgisi
- **Gezegen Küreleri:** sekiz gezegen + Ay için offline doku haritaları; Earth day/night/cloud katmanları, Satürn halkası, enlem/boylam ızgarası ve şehir konuma uçuşu
- **Galaksi Yüzeyi:** CC BY 4.0 koşullarıyla Samanyolu sanatçı haritası ve Andromeda gözlem görüntüsü üzerinde orbit/zoom incelemesi
- Statik GitHub Pages dağıtımı; arka uç API'si gerekmez

## Yerel çalıştırma

Gereksinimler: **Node.js 22** ve **npm**.

```bash
npm ci
npm run dev
```

Vite geliştirme sunucusu başlatılır. Production statik dosyalarını üretmek ve yerel olarak önizlemek için:

```bash
npm run typecheck
npm run build:dist
npm run preview
```

`npm run build:dist`, siteyi `dist/` klasörüne yazar. GitHub Actions da bu komutu kullanır. `npm run build` ise ayrıca eski statik yayın betiğini çalıştırarak kök dizine ve `docs/` klasörüne kopya oluşturur; düzenli yerel kontrol için `build:dist` yeterlidir.

NASA Bilim snapshot’ı, canlı yanıt çözümleyicisi ve yerel medya bütünlüğünün testleri için:

```bash
npm test
```

Testler Node.js 22’nin TypeScript type-stripping özelliğini kullanır; ağ erişimi gerektirmez. NASA Bilim UI regresyonları gerçek TSX component’ini Vite SSR ve jsdom ile çalıştırır; tarayıcı veya dış servis gerektirmeden canlı sorgu, fallback, iptal, pagehide, medya, oturum ve klavye/aria akışlarını mock verilerle kontrol eder.

## GitHub Pages dağıtımı

`.github/workflows/deploy.yml`, `main` branch'ına her push sonrası statik siteyi derleyip yayınlar. Pages'in çalışması için repository ayarlarında:

1. **Settings → Pages → Build and deployment → Source** bölümünde **GitHub Actions** seçin.
2. `main` branch'ına workflow değişikliği veya kod değişikliği push edin.
3. **Actions → GitHub Pages Statik Dağıtım** işinin tamamlanmasını bekleyin.

Site adresi: `https://cehennemgibiyim.github.io/NasaFTPOS/`

Pull request’lerde `.github/workflows/test.yml`, `npm test` ve `npm run build:dist` adımlarını çalıştırır. `main` branch’ına yapılan dağıtımlarda ise Pages build’ından önce `npm test` çalıştırılır; böylece katalog, medya checksum’ları ve statik derleme birlikte kontrol edilir.

Pages henüz etkin değilse Actions'ta `configure-pages` adımında hata alınabilir. Bu durumda önce Pages kaynağını GitHub Actions olarak etkinleştirin ve workflow'u yeniden çalıştırın.

## Kullanım

Uygulamada **Dosyalar**, **Programlar**, **Terminal**, **Galeri** ve **Hakkında** bölümleri bulunur. Arşivdeki örnekleri veya sanal diskteki dosyaları kullanabilirsiniz. **Harita** başlatıcısı tek pencerede beş sekme sunar: **2B Atlas**, **3B Samanyolu**, **Güneş Sistemi**, **Gezegen Küreleri** ve **Galaksi Yüzeyi**. Ayrı bir **Gezegenler** başlatıcısı yoktur; mevcut HYG/OpenNGC atlası ve FITS araçları korunur.

**NASA Bilim** başlatıcısı Harita’dan bağımsız yeni bir pencere açar. **Görev kataloğu** ve **Veri merkezleri** sekmeleri varsayılan olarak gömülü offline snapshot’ı kullanır; arama büyük/küçük harf ve Türkçe karakterlerden bağımsızdır. **Yerel medya** sekmesinde beş yerel kayıt, Türkçe ve aksanlardan bağımsız arama ile görev filtresi üzerinden açılır; görev detayındaki **Yerel medya** bağlantıları ilgili kaydı doğrudan çalışma alanına taşır. Görüntüler mevcut görüntü laboratuvarına, video ise yerel MP4/WebM oynatıcıya bağlanır. PIA26528 video kaynağının resmî NASA sayfası, indirilen Commons aynası, lisans denetim durumu ve byte-level doğrulanamama notu ayrı gösterilir; dış bağlantı oynatıcıya bağımlı değildir. **Canlı açık veri** sekmesinde ancak **Canlı dataset ara** düğmesine basıldığında `data.nasa.gov` CKAN `package_search` isteği yapılır. Bu sonuçlar görev durumu değildir; dataset metadata’sıdır. Doğrudan istek başarısız olursa mevcut NASA erişim katmanının CORS yedekleri yalnızca bu kullanıcı isteği sırasında denenebilir; sorgu metni ilgili hizmetlere iletilebilir. Ağ, CORS veya API hatasında canlı sonuç uydurulmaz ve aranan terime uyan offline görev/merkez kayıtları gösterilir. Seçili sekme, offline/medya filtreleri ve canlı sorgu metni yalnızca tarayıcıdaki `nasaftpos-nasa-science-session-v1` localStorage anahtarında hatırlanır; canlı sonuçlar, loading phase’i veya fallback state’i kaydedilmez. Bozuk storage verisi veya depolama hatası durumunda güvenli varsayılanlar kullanılır ve ek ağ isteği yapılmaz. Canlı sonuç panelinde metin/tema filtreleri ve title, maintainer ya da modified sıralaması yalnızca mevcut sonuçlar üzerinde çalışır; ek ağ isteği yapılmaz. NASA Bilim sekmeleri ok tuşları, Home ve End ile gezilebilir; medya penceresi Escape ile kapanır ve odağı ilgili medya kartına geri verir. Dataset kartları “Detayları göster” ile tam açıklama, metadata ve CKAN yanıtındaki tüm kaynakları açar; kapalı görünümde açıklama 3 satırla sınırlı ve ilk 3 kaynak gösterilir. Canlı sonuç panelinden görünür filtrelenmiş/sıralı sonuçlar CSV veya JSON olarak yerel indirilebilir; CSV’de temalar ve kaynaklar JSON array hücreleri olarak saklanır, ek ağ isteği yapılmaz.

Terminal örnekleri:

```text
ftlist /FTP/heasarc/hera/sample_files/sample.table.fits HC
ftselect '/FTP/heasarc/hera/sample_files/sample.table.fits[EVENTS]' 'outfile=!secilen.fits' 'expression=PI > 100'
fpack -g -v /FTP/heasarc/hera/sample_files/sample.image.fits
```

Oluşturulan `/home/...` dosyaları tarayıcının IndexedDB depolamasında tutulur. Tarayıcı verilerini temizlemek yerel dosyaları ve tercihleri siler.

## FITS ve arşiv sınırları

Bu proje tam CFITSIO veya HEASoft değildir. Aşağıdaki durumlar desteklenmez veya sınırlıdır:

- `RICE_1`, `HCOMPRESS_1`, `PLIO_1` ve `GZIP_2` sıkıştırma yöntemleri desteklenmez; `fpack` yalnızca satır bazlı GZIP_1 üretir.
- Genel P/Q/X değişken dizi tablo düzenleme yolları desteklenmez. FITS okuyucu genel heap deskriptörlerini takip etmez.
- XSPEC gibi büyük dış paketler yer almaz.
- Çok büyük dosyalar tarayıcının bellek sınırlarına tabidir.
- Canlı HEASARC erişimi ağ ve CORS/proxy koşullarına bağlıdır; yerleşik arşiv çevrimdışı fallback sağlar.
- NASA Bilim’deki 53 görev ve 48 merkez kaydı beş bilim alanında derlenmiş bir araştırma koleksiyonudur; **tam ve exhaustive NASA kataloğu değildir**. Görev durumları snapshot tarihindeki resmî sayfa bilgilerinden türetilmiştir ve canlı telemetry değildir; belirsiz kayıtlar `unknown` olarak işaretlenir.
- Yerel medya dosyaları offline olarak paketlenir; PIA26528’in resmî NASA binary’siyle byte-level karşılaştırma yapılamamıştır. Kaynak GIF’in edinildiği Commons aynası, ayna lisansı belirsizliği ve resmî provenance `DATA_SOURCES.md` ile medya manifestosunda açıkça ayrılır. Terra’nın yeni gözlem bitişi ve Ocak 2027 kapatma planı resmî duyuru kaynaklarıyla notlanmıştır.
- NASA Open Data’nın canlı `package_search` uç noktası dataset metadata’sı arar; evrensel, anahtarsız bir all-NASA mission API’si değildir. Doğrudan tarayıcı isteği CORS/ağ koşullarına bağlıdır; kullanıcı canlı sorguyu başlattığında mevcut erişim katmanının CORS yedekleri de denenebilir ve sorgu metni bu hizmetlere iletilebilir. Tüm denemeler başarısız olursa offline fallback kullanılır.
- Yerleşik paketler küçük örnek arşivlerdir; yeni README/Fortran metinleri de tam NASA belgeleri değil, yerel kısa özetlerdir.
- Harita kataloğu HYG v4.1 ve OpenNGC'den üretilmiş pinned offline alt kümeleridir. 3B yıldızlar doğrusal mesafe ölçeğinde gösterilir; bilinen deep-sky mesafeleri görselleştirme için logaritmik sıkıştırılır, mesafe bilinmeyen nesneler yön küresinde işaretlenir. Tam bilimsel katalog sorgusu veya FITS/WCS analizi için resmi veritabanlarını kullanın. Veri kaynakları, pinned commit'ler ve CC BY-SA 4.0 share-alike notları `DATA_SOURCES.md` dosyasındadır.
- Güneş Sistemi animasyonu efemeris değildir; yörünge ve cisim boyutları görsel olarak sıkıştırılmıştır. Sayısal referanslar NASA Planetary Fact Sheet ve Solar System Scope handbook’tır; gerçek değerler bilgi panelindedir. Samanyolu görseli sanatçı izlenimidir. Güneş/gezegen dokuları Solar System Scope (CC BY 4.0), galaksi görselleri ESO/NOIRLab (CC BY 4.0) kaynak ve atıflarıyla `DATA_SOURCES.md` ve `public/data/space/manifest.json` içinde belgelenmiştir.

## Proje yapısı

```text
src/                         React, TypeScript ve tarayıcı uygulama kodu
src/lib/fits.ts              FITS okuma
src/lib/fitsWrite.ts         FITS yazma, heap ve sağlama toplamları
src/lib/fitsTools.ts         ft* araçları ve GZIP_1 fpack/funpack
src/lib/skyMap.ts            Offline HYG/OpenNGC kataloğu ve koordinat yardımcıları
src/lib/galaxyScene.ts       Three.js/WebGL yıldız ve deep-sky render katmanı
src/lib/spaceGlobeScene.ts   Gezegen küresi, Earth shader ve konuma uçuş motoru
src/lib/galaxySurfaceScene.ts Galaksi görseli orbit/zoom motoru
src/lib/solarData.ts         Güneş Sistemi sayısal verileri ve yapı/atıf metadata'sı
src/lib/solarSystemScene.ts  Güneş Sistemi yörünge, doku ve simülasyon motoru
src/lib/spaceData.ts         Gezegen, galaksi ve offline şehir metadata'sı
src/data/map/                Gömülü pinned katalog alt kümeleri
src/components/apps/SkyMap.tsx Harita penceresi; beş görünüme tek sekme çubuğuyla erişim
src/components/apps/NasaScience.tsx Ayrı NASA Bilim penceresi; offline görev/merkez kataloğu, yerel medya ve kullanıcı başlatımlı canlı dataset araması
src/components/apps/NasaMedia.tsx Yerel görüntü/video galeri ve çalışma alanı
src/lib/nasaCatalog.ts NASA snapshot filtreleri, Türkçe arama ve CKAN yanıt çözümleyicisi
src/lib/nasaScienceState.ts NASA Bilim sekme/filtre/canlı metin oturum state’i ve güvenli storage yardımcıları
src/lib/nasaLiveResults.ts Canlı sonuç metin/tema filtreleri ve title/maintainer/modified sıralama helper’ları
src/lib/nasaLiveExport.ts Görünür canlı sonuçların CSV/JSON serialization ve indirme metadata’sı
src/lib/nasaMedia.ts Yerel medya yolu güvenliği, raster decode ve indirme yardımcıları
src/lib/nasaTypes.ts NASA Bilim veri modelleri ve Türkçe etiketler
src/data/nasa/catalog.json Sürümlü offline görev, merkez, kaynak, medya ve provenance snapshot’ı
public/data/nasa/catalog.json Aynı offline snapshot’ın statik kopyası
public/data/nasa/media/manifest.json Yerel medya dosyalarının rol, byte ve SHA-256 envanteri
scripts/nasaMedia.test.mjs Medya referans, checksum ve yerel kaynak testleri
scripts/nasaScienceState.test.mjs NASA Bilim oturum state’i round-trip ve bozuk storage testleri
scripts/nasaLiveResults.test.mjs Canlı sonuç filtre/sıralama ve deterministic mock testleri
scripts/nasaLiveExport.test.mjs Canlı sonuç CSV/JSON serialization ve visible-order testleri
scripts/nasaScienceUI.test.mjs NASA Bilim TSX UI, dataset detayları/dışa aktarma, klavye/aria, medya odak ve çoklu pencere ID regresyon testleri
src/components/apps/SpaceAtlas.tsx Harita içinde yeniden kullanılan Güneş Sistemi, gezegen küreleri ve galaksi görünümleri
src/components/apps/SolarSystem.tsx Güneş Sistemi arayüzü ve bilgi paneli
public/data/                 Yerleşik arşiv, örnek FITS, katalog ve uzay dokusu kopyaları
public/data/space/           Offline gezegen/galaksi dokuları ve kaynak manifestosu
public/programs/help/        Program yardım sayfaları
scripts/generate-data.py     Statik arşiv varlıklarını üretir
scripts/publish-static.mjs   Eski kök/docs statik kopya betiği
.github/workflows/test.yml Pull request test ve statik derleme iş akışı
.github/workflows/deploy.yml GitHub Pages Actions iş akışı (dağıtımlardan önce testler dahil)
programs/                    Eski/native derleme yardımcıları; statik uygulama bunları çalıştırmaz
```

Statik varlıkları değiştirmek isterseniz `python3 scripts/generate-data.py` betiğini kullanabilirsiniz. Betik birçok ikili varlığı da yeniden üretir; yalnızca gerekli olduğunda ve değişiklikleri inceleyerek çalıştırın.

## Kaynak gösterme

HEASARC verilerini kullanan çalışmalarda arşivin önerdiği kaynak gösterimi:

> This research has made use of data obtained through the High Energy Astrophysics Science Archive Research Center Online Service, provided by the NASA/Goddard Space Flight Center.

NasaFTPOS, NASA veya HEASARC tarafından resmi olarak desteklenen bir yazılım değildir.
