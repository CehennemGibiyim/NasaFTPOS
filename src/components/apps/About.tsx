"use client";
import { useStatus } from "@/lib/client";
import { ARCHIVE_URL } from "@/lib/archive";
import { useDesk } from "../desk";
import { Problem } from "../ui";

export function About() {
  const { open, openPath } = useDesk();
  const { data, error, loading, reload } = useStatus();
  const row = (k: string, v: string) => (
    <div className="flex justify-between gap-4 border-b border-rule/60 py-1.5">
      <dt className="text-soft">{k}</dt>
      <dd className="text-right">{v}</dd>
    </div>
  );
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-5 text-sm leading-relaxed">
      <section>
        <h3 className="mb-1 font-cond text-lg font-semibold">Bu bir işletim sistemi mi?</h3>
        <p>
          Hayır. HEASARC FTP, NASA&apos;nın yüksek enerji astrofiziği dosya arşividir: X-ışını ve gama ışını
          uydularının verileri, haritaları, katalogları ve çözümleme yazılımları. NASA sunucusunda yalnızca dosya
          okunur, orada program çalıştırılamaz. Bu masaüstü arşive bir işletim sistemi görünümü verir. Ayrıca W3Browse katalog sayfalarını içeride açabilir
          (terminal: open https://heasarc.gsfc.nasa.gov/W3Browse/...) ve Galeri&apos;de “Tüm arşiv” sekmesiyle arşivi
          kademeli tarayıp tüm görselleri toplayabilirsiniz.
        </p>
      </section>
      <section>
        <h3 className="mb-1 font-cond text-lg font-semibold">Programlar nasıl çalışıyor?</h3>
        <p>
          CFITSIO, HEASoft ft* araçları, PIMMS, Viewing ve McCammon hesaplarının tarayıcıdaki
          TypeScript uygulamaları yerel olarak çalışır; dosyalarınız bilgisayarınızdan çıkmaz ve NASA&apos;da program çalıştırılmaz.
          Yerleşik paketler tam NASA kaynak dağıtımı yerine küçük örnek arşivlerdir. Çok karolu GZIP_1
          sıkıştırması desteklenir; Rice/HCOMPRESS/PLIO/GZIP_2 ve P/Q/X tablo düzenleme yolları bu statik sürümde sınırlıdır.
          XSPEC gibi büyük paketler yer almaz.
        </p>
      </section>
      <section>
        <h3 className="mb-1 font-cond text-lg font-semibold">Sunucusuz çalışma</h3>
        {error && <Problem text={error} retry={() => reload()} />}
        <dl>
          {row(
            "Durum",
            loading && !data
              ? "Bakılıyor"
              : data?.live
                ? "Yanıt veriyor"
                : data?.latency
                  ? "Yanıt vermiyor"
                  : "Yerleşik arşiv",
          )}
          {data?.live && row("Yanıt süresi", `${data.latency} ms`)}
          {data?.server && data.live && row("Kendini tanıttığı ad", data.server)}
          {data && row("Son yoklama", new Date(data.checkedAt).toLocaleTimeString("tr-TR"))}
          {data && row("Şu anki bağlantı / bekleyen", `${data.active} / ${data.queued}`)}
        </dl>
        <button className="btn mt-3" onClick={reload} disabled={loading}>
          {loading ? "Yoklanıyor" : "NASA canlı durumunu yokla"}
        </button>
      </section>
      <section>
        <h3 className="mb-1 font-cond text-lg font-semibold">Arşive saygı</h3>
        <p>
          Arşivin kendi README dosyası aynı anda en fazla bir iki oturum istiyor. Bu yüzden tüm istekler iki
          kişilik bir kuyruktan geçer, klasör listeleri 6 saat saklanır ve arka planda tarama yapılmaz. Birçok
          görsel birden açıldığında sırayla gelmesinin nedeni budur.
        </p>
      </section>
      <section>
        <h3 className="mb-1 font-cond text-lg font-semibold">Kaynak gösterme</h3>
        <p>
          Yayında kullanırsanız README şu teşekkürü öneriyor: “This research has made use of data obtained
          through the High Energy Astrophysics Science Archive Research Center Online Service, provided by the
          NASA/Goddard Space Flight Center.” Bu uygulama NASA&apos;nın resmi bir ürünü değildir.
        </p>
      </section>
      <div className="flex flex-wrap gap-2">
        <button className="btn" onClick={() => openPath("README")}>
          Arşivin README dosyası
        </button>
        <button className="btn" onClick={() => open("terminal")}>
          Terminali aç
        </button>
        <a className="btn" href={ARCHIVE_URL} target="_blank" rel="noreferrer">
          Özgün adres
        </a>
      </div>
    </div>
  );
}
