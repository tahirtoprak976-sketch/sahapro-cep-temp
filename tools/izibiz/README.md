# SOLO • İZİBİZ test entegrasyonu, aşama 2

25 Aralık 2026 · Temel sürüm f9b095357b7a22a37cff140ff6eb88fcb167b665

## Test kapsamı

Yerel test kopyasında Faturalanacaklar → İZİBİZ test belgeleri. Doğrudan yol `#/fatura/izibiz-test`. Arayüz doğrulanmış sonuçları okur. Gerçek iş verileri ve telefon veritabanı kullanılmaz. İZİBİZ bağlantısı ve test carisi yerel araçta çalışır. Parola yalnız terminalde sorulur.

| Bağımsız deneme | KDV dahil TL | Tevkifat TL | Test alacağı TL | Son doğrulanan durum |
|---|---:|---:|---:|---|
| EF · 2 sefer + 1,5 saat | 29.400 | 0 | 29.400 | SEND - SUCCEED |
| EA · 2 sefer + 1,5 saat | 29.400 | 0 | 29.400 | 130 RAPORLANDI |
| EF3 · 3 sefer + 1,5 saat | 41.400 | 0 | 41.400 | SEND - SUCCEED |
| EFT · yük taşıma e-Fatura | 24.000 | 800 | 23.200 | SEND - SUCCEED |
| EAT · yük taşıma e-Arşiv | 24.000 | 800 | 23.200 | 120 RAPORLANACAK |
| **Test toplamı** | **148.200** | **1.600** | **146.600** | **5 belge** |

EFT ve EAT yeni testlerdir. Diğer üçü önceki denemenin ETTN'leriyle sorgulandı. EAT için 120, test raporu bekliyor anlamındadır. Hiçbir resmî rapor gönderilmedi. EF ilk örneğinin PDF uyarısında karakter sorunu vardı. Sonraki örneklerde sade karakterler kullanıldı.

624 kodu ve 2/10 yalnız sentetik yük taşıma örneğinde kullanıldı. 20.000 TL matrah üzerinden hesaplanan 4.000 TL KDV'nin 800 TL'si ayrıldı. 2/10, 4/10, 5/10, 7/10 ve 9/10 hesapları kuruş cinsinden sınandı. Belge gönderiminde sadece 624 ve 2/10 profili açıldı. Sistem gerçek iş için vergi kapsamı belirlemez.

## Cari ve mükerrer koruması

- SQLite test defteri aynı işletim sistemi kullanıcısının farklı proje klasörleri arasında paylaşılır. Konum `~/.sahapro-solo/izibiz-sandbox/registry.db`. Cihazlar arası ortak sunucu kilidi yoktur.
- Gönderim öncesi hakediş, iş kimlikleri, ETTN ve numara tek işlemde ayrılır. Zaman aşımı otomatik yeni gönderime yol açmaz. Sonuç belirsizken aynı ETTN sorgulanır.
- Kaydedilmiş beş denemenin kimlikleri fixtures.json içindedir. Yeni kurulumda bile bu beş örnek yalnız sorgulanır. Gönderim yolunun yarış ve hata testleri geçici veritabanında çalışır.
- Doğrulanan XML, PDF ve servis durumu sonrasında SOLO müşteri bakiyesi fonksiyonu kullanılır. Fatura ve iş bağlantıları ile gerekiyorsa negatif tevkifat düzeltmesi aynı işlemde kaydedilir. Hakediş ikinci kez borç olmaz. Kasa hareketi yaratılmaz.
- 32 eşzamanlı rezervasyonda tek gönderim hakkı, 16 eşzamanlı kayıtta tek düzeltme. Yazma kesintisinde işlem geri alındı. İki klasörden çevrimdışı tekrarda 5 belge, 8 iş ve 7 hareket korundu.

## Tekrar doğrulama

Node 24, Python 3.11+, Playwright ve Chromium. Proje kökünden çalıştırın.

```sh
python -m pip install -r tools/izibiz/requirements.txt playwright
node --test tools/izibiz/test-*.mjs
python -m unittest discover -s tools/izibiz -p 'test_*.py'
python tools/izibiz/run.py
python tools/izibiz/replay.py
python tools/izibiz/test_ui.py
```

Son iki komut doğrulanmış test dosyalarını tools/izibiz/solo-test-state içinde bekler. Tarayıcı yolu gerekirse SOLO_CHROMIUM ile ayarlanır. İki ekran genişliği 360 ve 1280 pikseldir. Fiziksel telefon, gerçek şirket verileri, üretim yetkileri, hukuki raporlama, iptal ve iade kapsam dışıdır. Birleşim ve yayın yapılmadı.
