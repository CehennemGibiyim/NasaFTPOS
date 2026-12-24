# NasaFTPOS

NasaFTPOS, NASA HEASARC FTP arşivini tarayıcıda gezen; FITS dosyalarını inceleyen, düzenleyen ve seçili NASA araçlarını yerel olarak çalıştıran statik bir masaüstü benzeri web uygulamasıdır. Sunucu, veritabanı veya NASA sunucusunda kod çalıştırma gerektirmez.

> **Önemli:** Bu, NASA'nın resmi bir ürünü değildir. Yerleşik arşiv ve paketler tam HEASARC dağıtımı değil; çevrimdışı gezinme ve uygulama akışlarını göstermek için hazırlanmış küçük demo içeriklerdir.

## Canlı site

[GitHub Pages üzerindeki NasaFTPOS](https://cehennemgibiyim.github.io/NasaFTPOS/)

## Özellikler

- HEASARC benzeri klasör ve dosya gezintisi; yerleşik arşiv ve canlı arşiv seçenekleri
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

## GitHub Pages dağıtımı

`.github/workflows/deploy.yml`, `main` branch'ına her push sonrası statik siteyi derleyip yayınlar. Pages'in çalışması için repository ayarlarında:

1. **Settings → Pages → Build and deployment → Source** bölümünde **GitHub Actions** seçin.
2. `main` branch'ına workflow değişikliği veya kod değişikliği push edin.
3. **Actions → GitHub Pages Statik Dağıtım** işinin tamamlanmasını bekleyin.

Site adresi: `https://cehennemgibiyim.github.io/NasaFTPOS/`

Pages henüz etkin değilse Actions'ta `configure-pages` adımında hata alınabilir. Bu durumda önce Pages kaynağını GitHub Actions olarak etkinleştirin ve workflow'u yeniden çalıştırın.

## Kullanım

Uygulamada **Dosyalar**, **Programlar**, **Terminal**, **Galeri** ve **Hakkında** bölümleri bulunur. Arşivdeki örnekleri veya sanal diskteki dosyaları kullanabilirsiniz. **Harita** başlatıcısı tek pencerede beş sekme sunar: **2B Atlas**, **3B Samanyolu**, **Güneş Sistemi**, **Gezegen Küreleri** ve **Galaksi Yüzeyi**. Ayrı bir **Gezegenler** başlatıcısı yoktur; mevcut HYG/OpenNGC atlası ve FITS araçları korunur.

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
src/components/apps/SpaceAtlas.tsx Harita içinde yeniden kullanılan Güneş Sistemi, gezegen küreleri ve galaksi görünümleri
src/components/apps/SolarSystem.tsx Güneş Sistemi arayüzü ve bilgi paneli
public/data/                 Yerleşik arşiv, örnek FITS, katalog ve uzay dokusu kopyaları
public/data/space/           Offline gezegen/galaksi dokuları ve kaynak manifestosu
public/programs/help/        Program yardım sayfaları
scripts/generate-data.py     Statik arşiv varlıklarını üretir
scripts/publish-static.mjs   Eski kök/docs statik kopya betiği
.github/workflows/deploy.yml GitHub Pages Actions iş akışı
programs/                    Eski/native derleme yardımcıları; statik uygulama bunları çalıştırmaz
```

Statik varlıkları değiştirmek isterseniz `python3 scripts/generate-data.py` betiğini kullanabilirsiniz. Betik birçok ikili varlığı da yeniden üretir; yalnızca gerekli olduğunda ve değişiklikleri inceleyerek çalıştırın.

## Kaynak gösterme

HEASARC verilerini kullanan çalışmalarda arşivin önerdiği kaynak gösterimi:

> This research has made use of data obtained through the High Energy Astrophysics Science Archive Research Center Online Service, provided by the NASA/Goddard Space Flight Center.

NasaFTPOS, NASA veya HEASARC tarafından resmi olarak desteklenen bir yazılım değildir.
