# Aynı fiziksel taşımada ayrı müşteri bedelleri (taslak)

Durum: yerel doğrulama geçti; taslak incelemeye hazırlanıyor. Canlı veri dönüşümü, merge veya deployment yapılmadı.

## Kullanım ve veri sözleşmesi

Fiziksel seferin İş Dosyası ekranında **Bu taşımanın müşteri bedelleri** bölümü açılır. Kullanıcı farklı müşteriyi, varsa o müşterinin şantiyesini, birim bedeli ve KDV bilgisini açıkça girer. Önizleme kayıt yazmaz. Ayrı işaretleme ve Kaydet gerekir; yönetici kilidi kuruluysa yeniden doğrulama uygulanır. Müşteri seçimi, fiyat veya KDV değişikliği önizlemeyi ve onayı düşürür. Arkaya geçen/kapanan oturum yazamaz.

Şema8 değişmez. Normal iş fiziksel kaynak olarak kalır. Ek müşteri bedeli aynı `work_records` deposunda `billing_only: true`, `physical_work_id`, `billing_source_snapshot`, `billing_linked_at` alanlarıyla tutulur. İkinci bedel bir fiziksel iş değildir. Kendi müşteri/şantiye/fiyat kaynağı ve hakediş kimliği vardır. Bir fiziksel kaynak/müşteri çifti için tek etkin bedel olabilir; eşzamanlı aynı gönderim aynı kaydı döndürür, farklı fiyat çakışması yazılmaz. Para/KDV otomatik atanmaz; sıfır açıkça yazılabilir, boş değer sıfır olmaz.

Örnek (yalnız sentetik): iki fiziksel sefer; kaynak müşterisi 13.000 TL/sefer, alıcı müşterisi 5.000 TL/sefer, %20 KDV hariç. Fiziksel toplam iki sefer; ayrı müşteri tutarları net26.000 ve net10.000 TL. Ayrı hakedişlerden ayrı cari borç oluşur. Ücret satırının miktarı yalnız hesaplama esasıdır; rapor ve CSV'de rolü ayrıca etiketlenir. Fiziksel miktar CSV sütununda ek bedel sıfırdır.

Ek bedel sefer, tonaj, personel çalışma günü, tekrar iş, saha akışı, mazot hakkı/tüketim paydası, taşeron maliyeti, döküm maliyeti veya ikinci sefer fişi üretmez. Müşteri raporunda ücret görünür; fiziksel iş sayısına eklenmez. Hakedişin kendi satırındaki miktar bedel hesaplamak için korunur. Fiziksel kaynak ve ek bedel finansal toplamda birer kez bulunur.

## Eski kayıtlar

Otomatik migrasyon yok. Eski işlerin kimliği, tutarı, açıklaması, taslağı ve eki açılışta değiştirilmez. Bağlı ek bedel olmayan eski seferler bugünkü davranışını korur.

Önceden ayrı yazılmış müşteri bedelini kaynak taşımaya bağlamak için ikinci bölümde kullanıcı belirli kaydı seçer. Yalnız aynı tarih/araç/personel/birim/miktar ve farklı müşterili adaylar gösterilir; bu benzerlik aynı taşımanın kanıtı olarak kabul edilmez. Kullanıcı aynı fiziksel taşıma olduğunu açıkça onaylar. Dönüşüm yeni iş/borç/tutar oluşturmaz, eski kaydın ID'sini ve fiyatını korur, yalnız rol/bağlantı metadata'sını ve güncelleme zamanını değiştirir.

Hakediş, tahsilat, imzalı/aktif fiş, şoför aktarımı, döküm, maliyet, yakıt, iç iş veya taşeron bağlantılı eski satırlar dönüştürülemez. Fiyatı olmayan eski satır otomatik fiyatlanmaz. Bu tür geçmiş işler ayrı inceleme gerektirir. Kesinleşmiş eski hakediş veya fiyat tekrar hesaplanmaz. Kısmi sefer miktarları bu ilk sürümde bağlanmaz; kaynak ve ek bedel miktarı aynı olmalıdır.

Fiziksel kapsam, etkin bağlı bedel varken değiştirilemez veya silinemez. Ek bedelin müşteri/kapsamı genel düzenleme üzerinden değiştirilemez. Ek bedelin fiyatı kendi açık onay ekranında, mevcut hakediş kilitleri altında düzenlenir. Yedek geri yükleme var olan bağlantıyı düşüremez veya yetim ek bedel oluşturamaz.

## Geçmiş denetimin kapsamı

Kullanıcının son yedeği ve sonradan doğrulanmış telefon kayıt makbuzları yalnız özel çalışma alanında incelendi. Eski merkezi kopya güncel kabul edilmedi. Yeni tam canlı anlık görüntü olmadığı açıkça belirtilir.

Denetim ayrı sonuçlar üretir: zaten fiyatlı kayıt; müşterinin kendi fiyatı boş fiziksel kaydı; başka müşteri altında olup ek bedel inceleme adayı olan fiziksel iş; açık kaynak referansıyla zaten ayrı bedeli yazılmış eski kayıt; varış kanıtı yetersiz kayıt. Farklı personelin işleri birleştirilmez. Başka satırların ham mesaj metni varış kanıtı sayılmaz. Koşullu 5.000 TL hesabı öneridir; geçmiş fiyat, KDV veya borç oluşturma onayı değildir. Satır bazındaki işletme verisi repository'ye veya CI'ya eklenmedi.

## Doğrulama

- `tests/work-billing168.test.mjs`: tutar/birim ayrımı, KDV dahil/hariç, geçersiz değerler, idempotentlik, kapsam değişmezliği, eski kaydı açıkça bağlama, hakediş sahipliği ve çift hakediş kilidi.
- `tools/e2e/work_billing168.py`: gerçek tarayıcı/IndexedDB; önizlemede yazmama, açık kayıt onayı, eşzamanlı kayıt, güvenlik kapıları, eski bedeli tutarı değişmeden bağlama, ayrı müşteri hakedişlerini gerçekten kesinleştirme, 320/390/768px.
- `tools/e2e/upgrade_billing168.py`: v3.10.64'ten aday sürüme gerçek service worker geçişi, şema8, önceki kayıt/taslak/ek dosya baytları değişmeden çevrimdışı açılış ve yeni modüllerin önbelleği.
- Var olan VM tabanlı iki Node harness'i yeni gerçek koruma fonksiyonunu import eder; assertion kaldırılmaz/değiştirilmez.
- Release manifest yalnız yetkili aday uygulama dosyalarının hash'lerini günceller; dondurulmuş QA ağacı değiştirilmez.

Sonuçlar: 262 Node test dosyası başarılı; 7 yeni bağımsız test başarılı. Mevcut 19 ilgili tarayıcı senaryosu ve yeni özellik/yükseltme senaryoları başarılı. İlk toplu çalıştırmada iki test yanlış çalışma seçeneği/port nedeniyle başarısızdı: üretkenlik testi sabit8841 portunda, hakediş güvenlik testi belgelenmiş `--require-fixed` seçeneğiyle tekrar çalıştırıldı ve geçti. Yeni yükseltme testi eski fiziksel işleri, eski ayrı bedel satırını ve kesinleşmiş hakedişi de bayt/değer eşitliğiyle korur; yeni bedel ekranı çevrimdışı açılır. Bütün repository tarayıcı senaryoları yeniden çalıştırılmadı; yalnız ilgili19 + yeni2 senaryo çalıştırıldı. CI sonucu yerel testlerden ayrı doğrulanmalıdır. Yeni yalnız-sentetik CI iş akışı bu21 senaryoyu yeniden çalıştırır; yayın adımı/yetkisi yoktur. Ayrıntılar `MULTI_CUSTOMER_TRANSPORT168_TESTS.json` dosyasındadır. Gerçek Android, gerçek Gemini ve canlı müşteri verisi üzerinde yazma testi yapılmadı.

## Güncel taslağın uyumluluk ve onaylı aktarım eki

Taslak güncel `gh-pages` ile birleştirildi; yayımlanmış faturalı iş/özgün ek aktarımı ve iki PDF yolu korunur. Aday v3.10.68, şema8. Otomatik migrasyon veya üretim verisi yazımı yoktur.

`SAHAPRO_REMOTE_WORK_BILLING_V1` yalnız açık güncel sohbet onayını taşıyan kayıtlı fiziksel kaynak kapsamı, mevcut farklı müşteri, açık bedel ve KDV ile çalışır. Telefonun `billing_enabled` izni varsayılan olarak kapalıdır; fatura/mahsup izninden türetilmez, PIN/yeniden doğrulama ve açıklamalı izin ekranıyla açılıp kapatılır. Kaynak kimliği, tarih, araç, personel, miktar, malzeme ve varış dahil fiziksel kapsam karşılaştırılır. Kaynağın fiyatı ek bedelin fiyatı olarak kullanılmaz; her bedel kullanıcı tarafından ayrıca açıkça belirlenir. Geçerli kaynak tekrar telefonun tam güncel damgasıyla yerel planlayıcıdan geçirilir.

Aynı gün/araç/personel kapsamında mevcut başka müşteri işi varsa, miktar farklı olsa da otomatik yeni bedel durur: eski bölünmüş ücretin tekrar yazılması önlenir. Bu bir mükerrerlik kanıtı veya otomatik birleştirme değildir; ayrı işlerin açık eşleştirme incelemesi gerekir. Aynı fiziksel kaynak/müşteri için zaten bağlı ve aynı fiyatlı bedel varsa yeni satır eklenmez. Farklı fiyat, değişmiş/silinmiş kaynak, öz müşteri veya pasif müşteri reddedilir.

Önce doğrulama ve kurtarma yedeği, ardından tek journaled IndexedDB transaction içinde izin/oturum/kaynak/tekrar denetimi yapılır. Sadece `billing_only` satırları ve işlem makbuzu yazılır; fiziksel iş, cari hareket, hakediş, kasa, yakıt veya döküm maliyeti yazılmaz. Bedel daha sonra olağan müşteri hakedişine alınabilir. İşlem kimliği tekrarında tek makbuz döner; başka kimlikle aynı kaynak/müşteri de ikinci ücret üretmez. Yerel ek bedel ekranının önizleme/onay şartları değişmez.

Yeni kanıtlar: `tests/remote-work-billing168.test.mjs`, `tools/e2e/remote_work_billing168.py` (gerçek Chromium/IndexedDB; izin, iki eşzamanlı gönderim, son makbuz yazısında enjekte hata ve tam rollback, preflight sonrası oturum kapanması, kaynak değişmezliği, dört fiziksel seferin dört kalması ve tek20.000TL ücret). Önceki fatura ve PDF tarayıcı senaryoları yeniden doğrulanır. Hiçbir gerçek işletme adı, kaynak kaydı veya müşteri bedeli test/CI dosyalarına alınmaz; gerçek aday liste yalnız özel çalışma alanında tutulur.
