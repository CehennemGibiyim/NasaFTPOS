# NASA programlarının tarayıcı sürümü

`build.sh`, kaynakları HEASARC arşivinden alır ve `public/programs` altına WebAssembly olarak derler.
Derlenmiş dosyalar depodadır; betiği yalnızca sürüm yükseltirken çalıştırın.

    EMSDK=/yol/emsdk WORK=/tmp/heasarc-build bash programs/build.sh

| Çıktı | Kaynak |
| --- | --- |
| `heatools` | CFITSIO 4.8.0, HEASoft 6.37.1 `heatools` ve `ape` |
| `pimms` | PIMMS 4.15b (Fortran, f2c ile C'ye çevrilir) |
| `viewing` | Viewing 3.4d |
| `ismabs` | McCammon ISM kesitleri; giriş programı `ismabs.c` bu projeye aittir |

Kaynağa yapılan yamalar `build.sh` içinde `sed` satırlarıdır. Hesaplara dokunulmaz.
PIMMS plazma tablolarından yalnızca Güneş bolluğu alınır (tamamı 184 MB).
`fpack`, bazı ondalıklı görüntülerde "invalid ZDITHER0" hatası verir. Aynı hata CFITSIO 4.8.0'ın Linux derlemesinde de vardır.
