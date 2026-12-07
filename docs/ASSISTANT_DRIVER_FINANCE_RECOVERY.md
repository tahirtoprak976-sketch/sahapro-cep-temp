# Şoför aktarımı ve finans regresyon kapanışı

7 Aralık 2026. PR331 taslak olarak sürer; merge, Pages deployment ve canlı yayın yetkisi yoktur. Başlangıç GitHub’dan doğrulanan `81de94e6bc76766296495dfa03db062ffa4942d7`, gh-pages tabanı `ff9b588`. Önceki çalışma korunur.

**Seçilen 9 açık test geçti.** Önceki 25 açık test envanterinde 16 dosya kalır. Genel teslim hâlâ PARTIAL; REVIEW_READY_DRAFT ilan edilmez. Mevcut 216 dosyanın hepsi bu tur yeniden çalıştırılmadı; önceki191 geçiş, yeni9 sonucu toplanıp “200 dosya güncel sürümde test edildi” denmez. Bu tur9 hedef,10 ilgili tarayıcı regresyonu,257 Node dosyası ve kurulu SW yükseltmesi sınandı. Resmî yayın CI’si commit oluşturulurken bekler; nihai aynı-SHA sonuçları [PR331 kapanış ekinde](https://github.com/tahirtoprak976-sketch/sahapro-cep-temp/pull/331) ve Actions’ta belirtilir.

## Ürün düzeltmesi ve kanıt

`js/driver-core.js` içindeki `payloadsToPlan` bakım dalında ilk fotoğraf indeksi doğrulayıcıya aktarılmıyordu. İlk iki kayda4 fotoğraf ayrılmış bir pakette bakımın4–5 indisleri yalnız metadata’da kalıyor, validator8 fotoğraftan hangi fotoğrafı kullanacağını bilmiyor ve bakım kartını seçmiyordu. Diğer3 kayıt kaydolurken bakım kaydı atlanabiliyordu; asistan sonucu yalnız kaydedilen3 kaydı gösteriyordu.

Bakım önerisi artık `photo: ph[0] ?? null` taşır. `ph`, mevcut `driverPhotoPolicy` tarafından yalnız tam/eşleşen fotoğraf sayısında üretilir. Eksik/fazla/reddedilmiş eklerde indeks atanmaz. İmza doğrulaması ve açık Kaydet onayı değişmez; model kendi yetkisini üretemez. Kalıcı kayıt şeması değişmedi.

Aynı yeni Node testi değişmemiş81de94e driver-core ile başarısız, adayda başarılıdır. `driver_import.py` özgün assertionlarıyla önce fuel2/expense2/maintenance-1/work2, sonra dört kayda ikişer fotoğraf sonucu verdi. Yeni `driver-maintenance-photos163.test.mjs` tam sıra, eksik/fazla/izinsiz ek ve photoCount0 reddini denetler. Mevcut driver.test çağrısı, diğer doğrulama çağrısında zaten bulunan gerçek `photoCount:2` bilgisini validateExtras’a da verir; eski maliyet/ok assertionları aynen korunur.

## Dosya bazında kapanış

| Test | Kök neden | Düzeltme ve doğrulama |
|---|---|---|
| driver_import.py | Ürün hatası | payloadsToPlan bakım fotoğrafını yalnız mainMeta.photos içinde taşıyordu. validateExtras öncesi photo indeksi yoktu; çok fotoğraflı pakette bakım satırı belirsiz/işaretsiz kalıyordu. js/driver-core.js bakım planına güvenli photoPolicy’den gelen ph[0] eklendi. 8 fotoğraf tam olarak4 doğru kayda; geçerli imza, süre değişiminde eski linkin korunması, sıfır Gemini. |
| driver_transfer.py | Geçersiz TEST dosyası | 20 dosya sınırı testi JPEG adında4 bayt test metni üretiyordu. İçerik doğrulaması haklı olarak reddediyordu. Aynı20 dosya, gerçek TEST JPEG baytlarıyla oluşturuldu. İptal, bozuk imza, çoklu paket, SW yönlendirmesi ve21 dosya sınırı assertionları korunur. |
| driver_bundle.py | Geçersiz TEST dosyası | Aynı20 sahte JPEG fixture problemi. ZIP/ayrı dosya sınırı testi geçerli JPEG kullanır; güvenlik doğrulaması değiştirilmez. Tek ZIP, nakit ayrı onayı, mükerrer kayıt,20 fotoğraf, bozuk paket ve imza reddi geçer. |
| driver_fast_share.py | Eski performans ölçüm sözleşmesi | Test bütün File.arrayBuffer okumalarını engelliyordu; mevcut prepareAttachment güvenlik kontrolü de böylece bekletiliyordu. Test byte doğrulama okumalarını ayrı sayar ve en az bir doğrulama olduğunu ayrıca assert eder; türetilmiş dosya okumaları/PDF font isteği0 kalır. Taze kullanıcı tıklaması, isteğe bağlı hazırlık, izin reddi ve kaynak değişimi kilitleri aynen test edilir. |
| parts_ledgers.py | Kapalı ayrıntı navigasyonu | Araç maliyet sekmesinin parça bağlantısı kapalı details içindeydi. Test bu kullanıcı erişimli bölümü açıp mevcut linke basar. 6000 TL tek gider; garanti/fotoğraf; ödeme-çek kilidi; atomic rollback; yedek/offline ve320/360/768px. |
| safe_form_save.py | Yanlış hata enjeksiyonu aşaması | Yeni bakım atomik transaction’ı attachments tablosunu içerir. Eski hata daha kayıt commit olmadan kesiyordu. Enjeksiyon bakım transaction’ını dışarıda bırakıp fotoğraf adımının transaction’ına uygulanır; HR korumasının genişlettiği mağazalar korunur. Yeni hit assertion’ı hedefe gerçekten ulaşıldığını kanıtlar. Tek gider/borç/stok, fotoğraf-only retry, iptal, bayat kayıt, kayıp sonuç, gezinme ve audit tutarları değişmez. |
| kismi.py | Eski yazma API’si / açık fiyat onayı eksikliği | Bakım artık add kullanır; eski test yalnız put’a hata enjekte ediyordu. İkisi de hedef bakım kaydında gerçek ConstraintError/abort ile sınanır. Eski işlere fiyat uygulama artık açık rule_only kaldırma seçimiyle onaylanır. Havale+banka+cari undo, bağlı hakediş koruması, kapanıp açılma, iki sekme, eski fiyatları geri alma; tüm sayısal assertionlar korunur. |
| shared_dump_migration.py | Eski şema / kanıtsız geçmiş fiyat beklentisi | Test v6 bekliyordu; aday v8. Tarihsel tarife kanıtı olmayan işe bugünkü200 TL×10 ton tutarı beklenemez. Bilinen2000 TL kayıt açık dump_cost ile ayrı; orijinal dayanağı eksik durum OLD-UNKNOWN olarak ayrıca tutulur ve null kalması/zamanla doldurulmaması assert edilir. 2000 TL korunur;2100 TL fiş tahmini değiştirir, ikisi toplanmaz. Bakiye10000 ve orijinal ek/yedek/kurtarma/bozuk yedek reddi korunur. |
| metraj.py | Kapalı kontrol kartı / taşınmış ana sayfa paneli | İş kartı ayrıntısı açılarak sözleşme/fiyat önizlemesi kontrol edilir. Eski data-yonetim yerine mevcut Öncelikler düğmesi/paneli kullanılır. FAIL listesi doluyken artık exit1 döner; yalnız başarılı process exit’i yeterli sayılmaz. Ekstralar8500; hakediş6000 tek kayıt; bakiye14500; sözleşmeye dahil0, çift fiyat/claim kilidi ve ölçüm uyarısı korunur. |

Ürün kodunda fotoğrafı doğrulamadan geçirme, bozuk JPEG kabul etme, geçmişe bugünkü tarife uydurma veya bakımın atomik yazımını parçalama yapılmadı. Finansal eşikler/expected tutarlar azaltılmadı. metraj.py’nin eski script’i hata yazdırıp0 çıkabiliyordu; bu tur hata exit’i kesinleştirildi ve yalnız bütün check’ler geçince başarılı sayıldı.

## Doğrulama

- 257/257 Node; ilk tam koşuda SW manifest hash kontrolü yakaladı, aday hash’i güncellenip aynı assertionla tekrar geçti. Test kaldırılmadı.
- 10 ilgili tarayıcı dosyası: driver_cash, driver_pdf, driver_journey, driver_group_share, maintenance_review116, ledger_ready137, price_application_finance, work_entry_safety, assistant_source_integrity161, assistant_hybrid162.
- Kurulu81de94e→aday SW yükseltmesi: şema8, kayıt/meta/taslak/ek baytları birebir;27 modül ve offline yeniden açılış geçti.
- Dondurulmuş 38 kart:15 hazır doğru,12 gereksiz soru; güncel yerel/hibrit26 hazır doğru,1 gereksiz soru. Eksik/fazla kart, kaçırılan zorunlu soru ve sessiz yanlış0. Kanıtsız3 alan hâlâ açık incelemede.
- Altın 20 mesaj/38 kart, dondurulmuş cevaplar, skorlayıcı ve önceki50 regresyon kontrolü değişmedi. Model isteği0; gerçek Gemini/Android çalıştırılmadı.

Ham sonuçlar, bütün 9 testin çıktısı,257 Node envanteri,10 regresyon çıktısı ve kalan16 dosya [test ekindedir](ASSISTANT_DRIVER_FINANCE_RECOVERY_TESTS.json). Önceki Aşama2 raporu tarihsel snapshot olarak korunur.

## Değişen dosyalar

Üretim: driver-core.js’te tek fotoğraf alanı; sw.js’te ayrı aday cache suffix’i. APP_VERSION3.10.59 ve şema8 korunur. PERSONNEL_LEGAL_RELEASE.json bu adayın driver-core/SW hashlerini içerir. Asıl hukuk/finans/yazma/onay mantığı değiştirilmedi.

Test: driver.test.mjs çağrı bağlamı, yeni driver-maintenance-photos163.test.mjs ve tabloda adı geçen eski testlerin fixture/navigasyon/hata-enjeksiyon sözleşmesi. Açık kullanıcı onayı, driver/ticketKey mükerrer koruması, kaynak imzası, HR transaction koruması, hakediş snapshot/double claim, NaN/Infinity/NULL, API bütçe/izin/iptal/90 saniye korunur. Gerçek kullanıcı IndexedDB’si, ana SAHAPRO, merkezi eşitleme ve uzak kayıt altyapısı kullanılmadı/değiştirilmedi.

## Kalan 16 eski dosya

`bos_sonuc.py`, `critic_photos.py`, `denetim.py`, `field_stream.py`, `gorunum.py`, `geri_donus.py`, `is_pano.py`, `research_integrity.py`, `review_consistency.py`, `sim.py`, `ses.py`, `t105.py`, `ultimate.py`, `ultimate_offline.py`, `yedek_matris.py`, `yonetim.py`. Bunların bu tur geçtiği iddia edilmez. Sonraki tur için ayrı hata envanteri korunur; eski uygulamaya zorla dönüş gibi veri bütünlüğünü etkileyen kontroller güvenlik kuralı gevşetilerek kapatılmaz.
