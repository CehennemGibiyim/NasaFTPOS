# Harita veri ve lisans notları

Bu dosya, **2B Atlas** ve **3B Samanyolu** görünümlerinde kullanılan katalogların kaynaklarını, pinned sürümlerini ve yapılan değişiklikleri açıklar. Uygulamanın diğer bölümleri bu notun kapsamı dışındadır.

## Özet

- **HYG v4.1** — yıldız koordinatları, uzaklıklar, parlaklık ve spektral bilgiler. Lisans: **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**.
- **OpenNGC** — NGC/IC ve addendum deep-sky kayıtları. Lisans: **CC BY-SA 4.0**.
- **three.js 0.188.0** — WebGL render motoru. Lisans: **MIT**.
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

## three.js

- Sürüm: **0.188.0** (`package.json` ve `package-lock.json` ile pinned)
- Proje: [three.js](https://github.com/mrdoob/three.js)
- Lisans: [MIT](https://github.com/mrdoob/three.js/blob/dev/LICENSE); telif ve izin metni `LICENSES/three-MIT.txt` içinde bulunur.

## Koordinat referansı

Galaktik düzlem ızgarası için J2000 kuzey galaktik kutbu `(RA 192.85948°, Dec 27.12825°)` ve galaksi merkezi yönü `(RA 266.4051°, Dec −28.9362°)` kullanılmaktadır. Bu yalnızca bir yön referansıdır; Samanyolu'nun bütün yıldızlarının katalog konumlarını içermez. Referans: [Galactic coordinate system](https://en.wikipedia.org/wiki/Galactic_coordinate_system) ve upstream astronomi koordinat tanımları.

## Üretim ve offline çalışma

`scripts/build-sky-map-data.py` betiği, yukarıdaki pinned CSV dosyalarından JSON alt kümelerini üretir. JSON dosyaları `src/data/map/` altında uygulamaya gömülüdür; `public/data/map/` altında da statik kopya olarak bulunur. Çalışma zamanı harici katalog API'si, CORS proxy veya galaxymap.net erişimi gerektirmez.

Yeniden üretmek için:

```bash
python3 scripts/build-sky-map-data.py \
  --hyg /path/to/hygdata_v41.csv \
  --openngc /path/to/NGC.csv \
  --openngc-addendum /path/to/addendum.csv \
  --output src/data/map
```

Üretimden sonra `src/data/map/*.json` dosyalarını `public/data/map/` klasörüne kopyalayın ve `DATA_SOURCES.md` içindeki SHA-256 değerlerini güncelleyin.
