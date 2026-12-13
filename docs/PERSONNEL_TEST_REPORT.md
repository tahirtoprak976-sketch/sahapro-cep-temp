# Kabul raporu · v3.10.62 adayı · 12.12.2026

**İlk denetim kararı BLOCKED. 13 Aralık ek kontrolleri aşağıda.** Taban c94e541c69402b453f942c103852cbc38d8bfa32, v3.10.61. Dal feat/personnel-centre165. Son SHA, karşılaştırma ve tamamlanan uzak koşular PR üzerinde izlenir. ANA ve canlı işletme verisine yazılmadı.

## Yöntem ve kanıt

- 259 Node test dosyası ayrı süreçlerde çalıştırıldı. Son yerel sonuç 259 PASS, 0 FAIL. Yeni dosya tests/personnel-centre165.test.mjs. Önceki dosya özeti doğrulaması değişen kaynak nedeniyle durdu, gerçek SHA-256 listesi güncellendikten sonra geçti.
- Yerel Chromium, 360 × 800, Europe/Istanbul, rastgele TEST veritabanı. tools/e2e/personnel_centre165.py arayüz, uygulamanın gerçek IndexedDB yazıcıları, gerçek PDF motoru ve pypdf ile çalışır. HR_TEST_OUT ile kanıt dizini seçilebilir. Form açılışı, düzenleme, sekmeler, yönetici onayı, şifreli arşiv, tekrar baskı, iptal arayüzden, toplu kurulum ve hesap senaryoları tarayıcıdaki uygulama servislerinden yürütülür.
- tools/e2e/personnel_workspace136.py eski kısayollar, salt okunur davranış ve 320, 360, 390, 768 genişlikleri PASS. İlk hatalı yeni modül yüklemesi düzeltildi. İlk 110 mm örneklerinde imza ikinci sayfadaydı. Kısa satır düzeni sonrasında üç örnek de tek sayfa. İlk yedek kontrolünde base64 öneki yerine çözülen SPBK1 baytları denetlendi. Altıncı izin olarak ayrı rapor kaydı da eklendi. Uygulama kilidinin transaction izni özgün IDB işlemine bağlandı.
- tools/e2e/upgrade_assistant159.py ile c94e541 → aday yerel geçiş PASS. Şema, eski kayıtlar, taslaklar, ekler, yeni önbellek ve çevrimdışı yeniden açılış denetlendi. Aynı geçiş son commit için CI'a eklendi.
- Geniş çalışma sırasında dört eski test sabit localhost 8841 adresi nedeniyle ilk denemede bağlantı hatası verdi. Aynı adreste aynı kaynakla operation_history, work_productivity, field_entry, payment_agenda geçti. Testlerin koşulları korunmuştur. Kesin dal sonucu için GitHub Actions çalışması ve PR takip edilir.

## 30 senaryo

|No|Durum|Kanıt ve sınır|
|---|---|---|
|1|PASS|Kart oluşturma, aynı id ile telefon düzenleme, aynı sicil reddi.|
|2|PASS|Eski TEST personelinin nesne karşılaştırması ve yükseltme. Gerçek cihaz verisi kullanılmadı.|
|3|PASS|Bir yıl öncesi 0, bir yıl tamamlanınca örnek çalışan 14 gün.|
|4|PASS|51 yaş örneği 20 gün.|
|5|PASS|Önceki 4 ve yeni 20 gün farklı hak yıllarında kaldı. Eksik geçmiş reddedildi.|
|6|PASS|20–26 Nisan 2026 için 23 Nisan ve pazar hariç 5 gün. Cumartesi de tatilse 4.|
|7|PASS|Evlilik mazereti, rapor ve ücretsiz izin yıllık bakiyeyi değiştirmedi. Babalık süresi mevzuat teyidi ayrıca bekliyor.|
|8|PASS|Ücretsiz izin gün sayısı aylık puantajda 1.|
|9|PASS|Plan 4+15, iptal 4+20, ret bakiye dışı, kullanım ve dönüş 4+15.|
|10|PASS|40 saat sözleşmede 50 fiilî saatten 5 fazla süre, 5 fazla çalışma. Kesin ücret hesabı yapılmadı.|
|11|PASS|İki araçla çakışan görev, izinli görev ve görevli izin onayı engellendi.|
|12|PASS|1.283 motor saati haftalık toplamı etkilemedi.|
|13|PASS|500 TL kasa avansı ve 2.500 TL banka ücret ödemesi birer hesaba bağlandı.|
|14|PASS|3.000 TL tahakkuk, 500 TL avans, 2.500 TL ödeme, defter bakiyesi 0.|
|15|PASS|Aynı istekle eşzamanlı iki çağrı, yeni istekle aynı gün tekrar, çift bağlı hareket reddi. Farklı günler arası dekont tekilliği kapsam dışı.|
|16|PASS|Makine teslimi ve iade, araç ataması mevcut filo kaydında.|
|17|PASS|Şantiye vardiyası ve zaman aralığı. Çok günlük tek belgenin otomasyonu yok.|
|18|PASS|Süresi dolan ehliyet, yaklaşan süre ve eksik SRC.|
|19|PASS|KKD teslimi ve İSG eğitim kaynağı ile PDF. Eğitim uygunluğu doğrulanmadı.|
|20|PASS|22 A4 ve 3 rulo gerçek PDF üretimi. Şablonun hukuki yeterliliği ayrı inceleme konusudur.|
|21|PASS|25 çıktıda Türkçe ad, imzasız ve taslak ibareleri pypdf ile doğrulandı.|
|22|PASS|A4 ve 110 mm PDF genişliği, üç rulo tek sayfa. Örnekler görsel olarak kontrol edildi.|
|23|PASS|İki indirmenin ve arşivden açılan PDF'nin baytları aynı. Defter, banka, kasa, izin ve iş kayıtları değişmedi.|
|24|PASS|Chromium çevrimdışı modunda belge oluştu.|
|25|PASS|Ayrı TEST alanına tam geri yükleme. Arşiv şifreli kaldı. İptal aslı korundu.|
|26|BLOCKED|Yerel merkezi kopya planı ve dosya özeti PASS. Gerçek sunucuya yükleme yapılmadı. Eski istemcinin yeni durumlarla çalışması onaylanmadı.|
|27|PASS|Müşteri mutabakat PDF'sinde sentetik maaş, kimlik, sağlık, personel adı ve iç maliyet izleri bulunmadı. Tüm dışa aktarım yolları için garanti verilmez.|
|28|BLOCKED|Tam son commit kontrollerinin sonucu PR'dan ayrıca doğrulanmalıdır.|
|29|PASS|Üretim ve tekrar baskı imzasız, otomatik imza işareti yok.|
|30|PASS|Yazıcı bağlanmadan PDF oluşturma ve arşiv, işletme verileri korunuyor. Fiziksel bağlantı kesintisi NOT TESTED.|

Gerçek Android, HPRT MT810, Bluetooth, fiziksel rulo değişimi ve baskı, gerçek banka dekontu, mali müşavir ve iş hukuku uzmanı kabulü NOT TESTED. Kayıtlı parolaların, saklama ve erişim politikasının işletme tarafından doğrulanması gerekir. Gerçek veriye geçilmemelidir.

## İkinci denetim

- v3.10.61 effectiveLeave işlevi ilk adayın ret ve iptal kararlarını izin saydı. Düzeltilen kayıtta eski ve yeni hesaplayıcı için ret ve iptal false, işe dönüş true. Yükseltme yönü ve geçmiş korunuyor. Eski istemciye yeni yedek dönüşü desteklenmiyor.
- Ek yerel sınamalarda 25 PDF seçeneği arayüzden çevrimdışı indirildi. Yanlış rol, kişi, parola, nakit avansa dekont ve aynı banka hareketine ikinci dekont reddedildi. Bağlantısız ortamda merkezi istemcinin aktarımı sahte alıcıyla denendi. Ayrı TEST alanına geri yüklenen ödeme ekinin arayüzden açılan içeriği aynıydı. Fiziksel donanım ve gerçek sunucu değerlendirmesine dahil edilmedi.

## 13.12.2026 · Mali ve arşiv denetimi

25b7eab üzerindeki bağımsız denetim, önceki 13–15 numaralı tek kanal testlerinin iki farklı giriş yolunu kapsamadığını gösterdi. Son kabul için aşağıdaki kontroller de gereklidir.

- tools/e2e/personnel_audit165.py, 360 × 800 Chromium. Aynı 500 TL avans iki sırayla ve eşzamanlı girildiğinde tek yazım. Maaş 30.000 TL, banka ödemesi 29.500 TL, aylık ve defter bakiyesi 0. Nakit hareketi yok. Eksik banka ve değişen önizleme tahakkuk bırakmıyor. Bir saat araç işinde günlük ücret onaylanana kadar kapanış yok.
- tests/personnel-audit165.test.mjs, geçersiz sahip, kopuk ödeme, ters banka hareketi, mükerrer dekont, kimlik içermeyen izin formu, yıl geçişi ve çakışan tatil.
- tools/e2e/personnel_legal_ui.py mevcut imza ve çıktı doğrulamalarına ek olarak her dosya işleminde yönetici doğrulaması yapıyor.
- tools/e2e/personnel_centre165.py eski tüm olumlu beklentileriyle birlikte kopuk ödeme bağlantılı yedeği yazmadan reddetmeli.
- Tam son SHA için GitHub CI kayıtları ve PR üzerindeki kanıtlar esas alınır. Eski v3.10.61 istemcisine yeni durumlarla doğrudan dönüş desteklenmiyor. Kurtarma için güncel veri korumaları korunmalı.
- Fiziksel Android, Bluetooth ve MT810 baskısı NOT TESTED. Yazıcı SDK bağlantısı bu yayında yok. Üretim verileri ve gerçek merkezi hesap kullanılmaz.
