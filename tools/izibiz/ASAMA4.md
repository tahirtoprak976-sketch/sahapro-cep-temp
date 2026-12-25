# SAHAPRO SOLO · İZİBİZ test merkezi

25 Aralık 2026 · Aşama 4 • Sadece sentetik kayıtlar

## Sonuç

| Kaynak | İşlem | Önce | İade | Kalan |
|---|---|---:|---:|---:|
| EF3 · SFT2026320578563 | 1 sefer + 0,5 saat | 41.400 TL | 13.800 TL | 27.600 TL |
| EF601 · SFT2026986543322 | 2 seferden 1 sefer | 22.400 TL | 11.200 TL | 11.200 TL |
| Toplam | 2 belge | 63.800 TL | 25.000 TL | 38.800 TL |

İZİBİZ test servisinde normal iade SFT2026173464000 ve tevkifatlı iade SFT2026385286511 için XML ve PDF geri alındı. İade bağlantısı belge numarası ve düzenleme tarihiyle kontrol edildi. ETTN ve iade edilen kalem miktarı yerel hareketle eşleştirildi. Belgeler tools/izibiz/solo-test-state altında PEF3 ve PEF601 adlarıyla bulunur. Yeni kurulum bu örnekleri tekrar göndermez. Test satırları yüzde 20 KDV'li, TRY ve yalnız sefer veya saat cinsindendir.

12 deneme hakedişinin önceki toplamı 246.800 TL idi. İki kısmi iadeden sonra 221.800 TL kaldı. Paket kurulumu bu noktada başlar. Bağımsız iptal simülasyonunda EF603 için 2.800 TL tevkifat düzeltmesi ters çevrildi. Test toplamı 224.600 TL oldu. Hakediş korunur. Ödeme veya kasa hareketi oluşmaz.

## İptal akışı

Talep beklerken alacak sabit kalır. Simülatör ayrı bir alıcı rolüyle karar üretir. ETTN, numara, alıcı, tutar, zaman, talep kimliği ve yanıt referansı kontrol edilir. Bekleyen iptal kısmi iadeyi engeller. Kısmi iadesi olan faturada otomatik iptal durur. Eksik, çelişkili veya geç yanıt cari hareketi oluşturmaz. Test zaman aşımı teslimden itibaren 8 gün olarak modellenmiştir. Gerçek portal süresi ve işlemler için güncel resmî kayıt esas alınmalıdır.

Bu pakette gerçek GİB iptal kaydı, mali mühür, elektronik imza veya gerçek karşı taraf yanıtı yoktur. İZİBİZ test sisteminde bu aşamada temel e-Fatura iptali yapılmadı. İptal ekranındaki onay bağımsız bir simülasyondur. Dışarıdan gelen bir metin veya cihaz isteği onay olarak kullanılmaz.

## Çevrimdışı kurulum

Linux x86-64, glibc 2.28 veya üzeri, CPython 3.12 ve venv, Node.js 24, OpenSSL ve saat dilimi verisi gereklidir. Kullanılan 13 Python paketi wheels içinde yer alır. Test paketi kökünde, ayrı bir kullanıcı ve boş kurulum diziniyle çalıştırın. Kurulum veritabanı, iki cihaz anahtarı ve 30 günlük test sertifikası üretir. Servis başlamaz.

```sh
sh tools/izibiz/install-test.sh
.test-env/bin/python tools/izibiz/hub.py check .test-center
.test-env/bin/python tools/izibiz/smoke.py .test-center
.test-env/bin/python tools/izibiz/hub.py backup .test-center
```

smoke.py yedeği geçici dizine geri yükler, sadece yerel makinede rastgele bir port kullanır ve test bitince sunucuyu kapatır. Elle başlatmak için aşağıdaki komut kullanılabilir.

```sh
.test-env/bin/python tools/izibiz/hub.py serve .test-center --port 8443
```

Varsayılan adres 127.0.0.1'dir. İzole özel ağ denemesi için ilk kurulumda SOLO_TEST_BIND ile sunucunun özel IPv4 adresi seçilebilir. Bu seçenek fiziksel ağda denenmedi. systemd şablonu yerel erişimle sınırlıdır. Şablon /opt/solo-test dizinini ve sahapro-test kullanıcısını varsayar. Sisteme kurulmadı veya etkinleştirilmedi. .test-center dizinini paylaşmayın. Cihaza yalnız kendi anahtarını ve cert.pem dosyasını verin. Sunucu anahtarı ve diğer cihazların anahtarları merkezde kalır.

## İstemci ve denetim

HTTPS POST isteklerinde X-Device ve Authorization Bearer kullanılır. Cihaz kimlikleri phone ve tablet olarak tanımlıdır. /test/health ve /test/status boş JSON nesnesi alır. /test/issue sabit örneğin kaydını getirir. /test/request-cancel için örnek gövde `{"kind":"EF603"}`. Yeni talebin zamanı test belgesinin tarihine göre geçmişse talep kapanır. Sabit tarihli çevrimdışı prova için phase4.py kullanılır.

Yerel operatör sadece deneme talebinde simulate.py ile APPROVED veya REJECTED yanıtını canlandırabilir. Bu komut yetkili kurumla iletişim kurmaz. Gerçek onay entegrasyonu devre dışıdır. Kayıtlar ve denetim izi SQLite veritabanındadır. İki ayrı merkez arasında eşitleme yoktur. Tek test merkezi kullanılmalıdır.

## Testleri tekrarlama

```sh
node --test tools/izibiz/test-*.mjs
.test-env/bin/python -m unittest discover -s tools/izibiz -p 'test_*.py'
.test-env/bin/python tools/izibiz/replay.py
.test-env/bin/python tools/izibiz/phase4.py
```

Tarayıcı kontrolü için ayrıca Playwright ve Chromium kurulmuş bir ortamda test_ui.py çalıştırılır. 360 ve 1280 piksel genişlikleri sınandı. Bu, fiziksel Samsung veya ana uygulamanın tamamının kabul testi değildir. Paket test aracını ve ihtiyaç duyduğu SOLO modüllerini içerir.

## Başvuru kaynakları

- https://dev.izibiz.com.tr/
- https://izibiz.com.tr/e-belge-onemli-baglantilar/
- https://ebelge.gib.gov.tr/
