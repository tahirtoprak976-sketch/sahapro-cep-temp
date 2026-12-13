# SAHAPRO SOLO — Aşama2

Local-First Hybrid Assistant & Regression Recovery

**Durum: PARTIAL.** Taslak PR331 korunur. Merge, canlı yayın ve Pages deployment yapılmaz. Raporun test kapanış bölümü tamamlanan envanterle güncellenir; bekleyen kontrol geçmiş gibi sunulmaz.

Güncel devam (11 Aralık 2026): [elle malzeme teyidi ve CI166 raporu](ASSISTANT_CONFIRMATION_CI166.md). Önceki teslimin CI sonucu SUCCESS olarak doğrulandı; aşağıdaki tarihli envanterler kendi sürümlerinin kaydı olarak korunur. Yeni başlığın CI sonucu ve kalan kanıt sınırları devam raporunda ayrı gösterilir.

Güncel CI devamı (13 Aralık 2026): [CI runtime167](ASSISTANT_CI_RUNTIME167.md). Parent CI ana işi geçti; ek eski-test işi başarısızdı. Kurulu tarayıcı ve PIN hazır olma kontrolleri test düzeneğinde düzeltildi. Yeni başlığın CI sonucu ayrıca doğrulanmalıdır.

## Referans ve çalışma sınırı

GitHub’dan PR331’in açık/taslak/merge edilmemiş olduğu ve başının `44c4eebc4a707faf849112587c221e4d36440295` olduğu doğrulandı. Uygulama referansı `f79760ff829696dc8626aab460da1dd644855b80`, taban `ff9b588` /v3.10.59. Önceki kaynak bütünlüğü,20 mesaj/38 beklenti ve50 Node kontrolü korundu. Eski fixture, beklenen sonuç, dondurulmuş yanıt ve skorlayıcı dosyalarına değişiklik yok. Şema8 ve APP_VERSION3.10.59; aday SW önbelleği ayrı `...batch-intelligence162-hybrid163`. Bu yayın değildir.

## Yerel öncelikli yol ve sınırları

1. Normal komut/sohbet/finans yönlendirmesi önce çalışır. Ek dosya, SP1 şoför kodu, düzeltme/aktif taslak devamı ve açık finans/işlem komutları hibrit yolun dışındadır.
2. Otomatik hibrit yol **en az iki başlıklı WhatsApp mesajı** içindir. Çevrimiçi kullanımda kayıtlı gönderen kanıtı gerekir. Tek mesaj ve kayıtsız gönderenin çevrimiçi akışı mevcut model/telefon doğrulamasında kalır. Bağlantısız metin açık inceleme ve kapsam görünümüyle yerel okunabilir; imzalı paket buraya alınmaz.
3. `prepareHybrid` mevcut offline okuyucuyu birincil kanıt üreticisi yapar. Telefonun kanıtladığı kart Gemini cevabı beklerken yeniden kurulmaz. Kaynak blok/satırları `parsed`, `unresolved`, `context` veya ek adayda `review` olarak tutulur. Pilotun34 boş olmayan satırının tamamı görünür;38 iş/yakıt kartı ayrı kalır. İşlenmemiş açıklama/ödeme notu sessizce tamamlandı sayılmaz.
4. Model yalnız çözülemeyen kaynakları/alan bağlamını görür; tamamen çözülmüş parti için çağrı yoktur. Modelin mevcut yerel kartta verdiği alanlar otomatik uygulanmaz. Ek iş adayı yalnız kaynak sözleşmesi ve mevcut telefon doğrulamasından sonra **işaretsiz inceleme** olarak eklenebilir. Bu konservatif aşama, modelin bilinmeyen alanları kendiliğinden tamamlama yetkisini genişletmez.
5. API hatası/eksik cevap yerel kartları ve kapsamı korur. İptal, mevcut istek kapsamının90 saniye/izin/bütçe/iptal kapısını kullanır ve tamamlanmış yeni taslak yayımlamaz. Taslak görev metadatası saklanabilir; işletme kaydı yazılmaz.

Üretim: `assistant.js` → sınırlı hibrit yönlendirme → `assistant-hybrid.js` → `offlinePlan` → mevcut `validatePlan`/confidence → doğrulanmış model atfı → mevcut inceleme/Save preflight. Diğer görevlerin ajan araçları ve belge/finans akışı korunur.

## Kaynak kimliği sözleşmesi ve mahremiyet

- Hibrit oturuma özgü nonce + blok/kart/satır atfı, yalnız bellekte WeakMap kayıt defterindedir. Önceki aynı ham metin oturumunun kimliği de kabul edilmez.
- Şema ve `prepare_plan` sözleşmesinde geçici `source_id`, iki tam sayılı `source_range`, alıntı, gönderen ve tarih vardır. Hibrit şemadaki ID enum’u yalnız telefondaki mevcut adayları sunar; enum **güven kanıtı sayılmaz**.
- Telefon ID’yi, özgün karakter aralığını, tam alıntıyı, göndereni, kart türünü ve tarihi yeniden denetler. Yanlış ID, başka blok atfı, bozuk aralık, tekrar kullanılan ID ve tür/sender uyuşmazlığı otomatik seçilemez. Eşit adaylar seçilmez.
- Geçerli aynı kaynak atfında modelin tarihi veya başka kanıtlı alanı çelişirse ilgili mevcut güvenlik kapısı devreye girer. Telefonun doğru tarihi modelin yanlış tarihiyle değiştirilmez. Sahte/bağlanamayan model önerisi, bağımsız doğru yerel kartın üstüne yazamaz.
- Yeni model adayı yalnız şemanın normal alanlarıyla doğrulanır. `from_driver`, `driver_entry_id`, `_fieldEvidence`, `approved` ve benzeri model yetki bayrakları kabul edilmez. Model imza/telefon kanıtı veya kayıt onayı üretemez.
- `withoutSourceReferences` doğrulamadan sonra ham inceleme planını temizler; `cleanTask` ve `saveTaskProposal` kalıcı sınırda tekrar temizler. İşletme şeması, görev kaydı, örnek/diagnostic planı ve tanılama loguna geçici ID/aralık eklenmez. Kaynak metin ve normal alanlar korunur.
- PR327 minimizasyon/maskeleme/geri çevirme korunur. Tam işletme kataloğu modele gönderilmez. Taklit gerçek uygulama pilotunda kayıtlı adın dış istekte maskelendiği doğrulanır. Gerçek API anahtarı veya gerçek işletme verisi kullanılmadı.

Başlıca kaynaklar: `assistant-hybrid.js:13–88`, `assistant-source-context.js:24,34,161,202,236`, `offline-whatsapp.js:68–86`, `assistant-task.js:12,32`, `assistant-core.js:assistantSchema`, `assistant-agent-core.js:AGENT_SYSTEM`. Satırlar çalışma sonu SHA’sında denetlenebilir.

## Dört ayrı ölçüm

| Ölçüm | Aşama1 | Aşama2 | Sınır |
|---|---:|---:|---|
| A: eski dondurulmuş toplu hazır doğru |15/38|15/38|Eski yanlış model tarihleri onaylanmadı|
| A: gereksiz soru |13|12|Yalnız ortak malzeme sorusu2→1;11 tarih sorusu sürer|
| B: güncel offline /yerel hibrit hazır doğru |26/38|26/38|Model doğruluğu değildir|
| B: gereksiz soru |2|1|Oracle açısından1; malzeme kaynakta olmadığı için soru gizlenmez|
| B: yanlış alan |3|3|Üçü de işaretsiz/açık inceleme; kanıtsız bilgi doldurulmadı|
| B: eksik/fazla /kaçırılmış zorunlu soru /sessiz yanlış |0/0/0/0|0/0/0/0|38 kartın tamamı ayrı|
| C: taklit Gemini gerçek uygulama |küçük2 kaynak pilotu|20 mesaj,6 senaryo|Gerçek Gemini sayılmaz|
| D: gerçek Gemini /fiziksel Android |Yapılmadı|Yapılmadı|Yetki yok; çağrı0|

`tools/measure-hybrid162.mjs`, mevcut scorer’ın ilk offline okuyucu importunu test adaptörüyle değiştirir; kalan skorlayıcı gövdesi byte-for-byte aynıdır ve SHA256 rapora yazılır. Kaynak scorer/fixture/oracle/yanıt dosyaları değiştirilmez. Böylece yeni üretici gerçek çalıştırılırken başarı ölçütü değişmez.

## Kalan üç alan ve sorular

**r09/1:** metinde `arnavutkoy imrek mustafa` vardır; mevcut kart/alias veya açık müşteri rolü kanıtı yok. Yeni müşteri otomatik açılmaz ve mevcut başka müşteri seçilmez. Soru etiketinde kaynakta geçen aday adı görünür. Doğrulanmış müşteri alanı boş kalır; oracle’ın beklediği `new:İmrek Mustafa` elde edilmiş sayılmaz.

**r17/1–2:** iki ayrı sefer aynı mesaj satırı, gönderen, tarih, müşteri/şantiye ve araç bağlamındadır. Kaynakta malzeme yoktur. Onaylı malzeme kuralı bulunmadığından hafriyat üretilmedi. Bir ortak malzeme sorusu, yalnız bu iki kartın aynı alanına hedeflenir; işler birleşmez. Başka mesajdaki aynı miktar veya başka kişinin işi bu gruba giremez. Kalıcı yeni iş kuralı oluşturulmadı. Böyle bir kural ayrıca açık kullanıcı onayı gerektirir.

B ölçümünde10 soru grubu görünür:7 gerekli grup,2 sözleşmeye dahil çalışma için isteğe bağlı miktar/süre ve oracle’ın “gereksiz” saydığı1 ortak malzeme sorusu. İşletme kanıtı açısından bu son soru gereklidir. Cevap kayıt yetkisi değildir; mevcut `assistant_context111` testi yalnız hedef alan/kartların değiştiğini, elle düzenlenmiş diğer alanın korunduğunu ve kayıt yazılmadığını aynen denetler.

## 38 kartın karşılaştırması

| Kart | Aşama1 dondurulmuş toplu | Güncel yerel/hibrit | Kalan yanlış alan | Sorular |
|---|---|---|---|---|
| r01/1 | Hazır | Hazır | — | — |
| r02/1 | Hazır | Hazır | — | — |
| r03/1 | İnceleme | İnceleme | — | vehicle |
| r04/1 | Hazır | Hazır | — | — |
| r04/2 | İnceleme | Hazır | — | — |
| r05/1 | Hazır | Hazır | — | — |
| r05/2 | İnceleme | Hazır | — | — |
| r05/3 | İnceleme | Hazır | — | — |
| r06/1 | Hazır | Hazır | — | — |
| r07/1 | Hazır | Hazır | — | — |
| r08/1 | İnceleme | İnceleme | — | date |
| r09/1 | İnceleme | İnceleme | customer | customer |
| r09/2 | İnceleme | Hazır | — | — |
| r09/3 | İnceleme | Hazır | — | — |
| r10/1 | Hazır | Hazır | — | — |
| r10/2 | İnceleme | İnceleme | — | quantity |
| r11/1 | Hazır | Hazır | — | — |
| r12/1 | İnceleme | İnceleme | — | quantity |
| r12/2 | Hazır | Hazır | — | — |
| r13/1 | İnceleme | Hazır | — | — |
| r13/2 | İnceleme | Hazır | — | — |
| r13/3 | İnceleme | Hazır | — | — |
| r13/4 | Hazır | Hazır | — | — |
| r14/1 | Hazır | Hazır | — | — |
| r14/2 | İnceleme | Hazır | — | — |
| r15/1 | Hazır | Hazır | — | — |
| r16/1 | Hazır | Hazır | — | — |
| r16/2 | İnceleme | İnceleme | — | customer |
| r16/3 | İnceleme | İnceleme | — | customer |
| r17/1 | İnceleme | İnceleme | material | material |
| r17/2 | İnceleme | İnceleme | material | material |
| r17/3 | İnceleme | Hazır | — | — |
| r18/1 | Hazır | Hazır | — | — |
| r18/2 | İnceleme | Hazır | — | — |
| r19/1 | İnceleme | İnceleme | — | quantity |
| r19/2 | İnceleme | İnceleme | — | vehicle, customer |
| r19/3 | İnceleme | İnceleme | — | vehicle |
| r20/1 | Hazır | Hazır | — | — |

Tam beklenen/değer/kanıt/güven/bloker karşılaştırması: [Aşama2 kart izi](ASSISTANT_BATCH_INTELLIGENCE_PHASE2_CARDS.json). Önceki ham dondurulmuş öneriler [Aşama1 izinde](ASSISTANT_BATCH_INTELLIGENCE_CARDS.json) korunur. Hibrit modelden aynı38 kartın yeniden tahmin edilmesi istenmediği için yeni “ham model38” sonucu uydurulmaz.

## Taklit uygulama pilotu ve regresyonlar

`assistant_hybrid162.py` gerçek Chromium/IndexedDB/uygulama akışında20 mesajı altı kez, yalnız intercept edilen Gemini ile işler: doğru kaynak/date; yanlış tarih+sahte ID; eksik cevap; tekrar kullanılan ID;403 API hatası; kullanıcı iptali. Her senaryoda kaynak kapsamı korunur, işletme yazımı0, model isteği1, ajan turu0. İptalde yeni kart basılmaz ve metin korunur. Tam çözülmüş iki kayıtlı kaynak için mevcut `assistant_source_integrity161.py` çağrı sayısı1→0 olmuştur; eski ad/tarih/araç/mobil/kayıt değişmezliği assertion’ları korunur. Sahte ID negatifleri yeni pilotta ayrıca sınanır.

Yeni Node dosyası47 kontrol içerir: r01–r20,5/10/20/50/100 mesaj; finans/ek/SP1/düzeltme ayrımı; sahte/çapraz/tekrar/önceki oturum ID’si; tarih çelişkisi; boş yanıt/hata/iptal; kalıcı görevde kaynak referansının atılması; reddedilmiş alias; sahte imzalı sürücü ve kanıt bayrağı. Önceki50 kontrol kaldırılmadı. Aynı eski tarih çelişkisi UI testleri değişmedi.

İlk geniş tarama iki yeni yönlendirme uyumsuzluğu yakaladı: tek mesajlı tarih teyidi (`assistant_context111`/`assistant_confidence100`) ve kayıtsız gönderenin geçmiş yakıt preflight’ı (`integrity_audit`). İlgili testlerin assertion’ları değiştirilmeden otomatik hibrit sınırı daraltıldı; aynı testlerin tekrarları geçti. İlgili güvenlik/finans kapısı gevşetilmedi.

## Şifreleme testinin rastlantısal hatası

Eski `live-access-core.test.mjs` şifreli metnin son iki karakterini `AA` yapıyordu. Bu, bazen metni veya çözümlenen baytları gerçekten değiştirmeyebilir; “Missing expected rejection” kriptografik korumanın atlandığına kanıt değildi. Test artık base64url baytlarını çözer, ilk baytı XOR ile kesin değiştirir, hem metnin hem baytların farklı olduğunu assert eder ve aynı AES-GCM açmanın reddedilmesini bekler. Orijinal roundtrip, kimlik/yön/kanal/son kullanma kontrolleri aynen kalır; üretim şifrelemesi değiştirilmedi.

## 43 eski tarayıcı dosyası

Kaynak envanter önceki `ASSISTANT_BATCH_INTELLIGENCE_TESTS.json` dosyasından alındı. Her43 dosya, ff9b588 uygulaması ve değişmemiş Aşama1 uygulaması üzerinde aynı yerel Chromium ortamında, assertion’ları koruyan URL-only adaptörle çalıştırıldı (86 sonuç). İki uygulama her dosyada aynı çıkış sonucunu verdi. Bu, ilk taramadaki43 sonucun PR331’e yeni regresyon olarak topluca atfedilemeyeceğini gösterir; tümünün ürün açısından doğru olduğunu göstermez.

Resmî CI kapısında bu43 içinden yalnız `hakedis_price_probe.py` vardır ve doğru CLI `--require-fixed` gerektirir. Bu modda iki sürümde de geçti. Varsayılan mod eski açığı yeniden üretmeyi bekler; yanlış modun başarısızlığı ürün regresyonu sayılmaz. `sim.py`’nin ilk argümanı URL değil sayısal tohumdur; önceki genel tarama bu dosyada doğru simülasyonu çalıştırmamıştır. Bu CLI/fixture engeli ayrıca açık tutulur.

Legacy testler kaldırılmadı veya atlanmadı. Eksik demo araç/personel varsayımı için açık, yalnız localhost’ta boş TEST profiline yazabilen3 araç/3 personel fixture’ı eklendi; üretim bootstrap’ı ve gerçek katalog geri getirilmedi. Eski PDF testlerinin artık geçersiz sayılan kısa `%PDF...EOF` dizileri yerine deterministik geçerli TEST PDF’leri üretildi. Finansal threshold/assertion gevşetilmedi. Değişen eski UI başlığı exact yeni başlıkla sınanır; kapsam/tutar kontrolleri korunur.

Gerçek ürün düzeltmesi: aynı şoför paketinin iki kez seçilmesi, genel ek dedup’ından önce reddedilir. Önceki ekler korunur. Aynı uyarlanmış driver-PDF testi ff9b588’de çift paket satırında başarısız, adayda başarılıdır. Bu test; imza, fotoğraf eşleştirme, tekrar kayıt ve onaysız kayıt korumalarını da denetler. ZIP paketinin sonraki eski paylaşım UI senaryosu gibi kalan ayrı hatalar başarılı gösterilmez.

Dosya bazlı resmî kapı/baseline/neden/düzeltme/sonuç envanteri, tamamlanan bütün denemeler ve açık engeller test JSON ekiyle aşağıya eklenir.

## Performans, API ve bellek

İstek içi müşteri/araç/alias indeksleri `sourceMatcher` ile bir kez hazırlanır; kalıcı veya değişmiş kartı tutabilecek çapraz istek cache’i yoktur. Offline okuyucu, birincil motorun bütün satırlarını zaten kanıtladığı kaynakta ikinci parser’ı tekrar çalıştırmaz; boşta kalan satır varsa bağımsız fallback korunur.

Ölçüm protokolü: aynı Node/ortamda dönüşümlü Aşama1–Aşama2,3 ısınma +7 ölçüm, açık GC; tekil/dondurulmuş toplu/offline ayrı. Ayrılan heap farkı ölçülür; retained heap veya peak RSS diye sunulmaz. Tarayıcı yükü ayrıca belirtilir. Son durağan karşılaştırma ve örnekler test ekine konur. Yerel model isteği0/ajan turu0;20 mesajlık taklit istek yaklaşık41KB/1 istek/0 ajan turu; gerçek maliyet0. Tam kanıtlı iki kaynak1→0 taklit API isteği.

## Gerçek Gemini/Android sonraki pilot planı (bu aşamada yapılmadı)

Ayrı açık izin sonrası önce yalnız takma adlı20 mesaj, aynı telefon kanıtı ve maskelenmiş istek ile1 temel +en fazla1 tekrar isteği önerilir. Model sürümü sabitlenir; istek başı mevcut90 saniye sınırı, günlük yerel limit ve iptal korunur. Önerilen üst sınır toplam2 üretim isteği, istek başı16k çıktı tokenı, hesaplanacak giriş token tahminiyle birlikte **en fazla1 USD harcama tavanı**; seçilen modelin o günkü fiyatı bu tavanı karşılamıyorsa istek yapılmaz. Bu bütçe henüz onaylanmış değildir. API anahtarı bu sohbette istenmez.

Fiziksel Android’de önce yedek ve veri/ek fingerprint’i, sonra offline/online draft-only5/10/20 mesaj, iptal/yeniden açılış ve kayıtsız gönderen fallback kontrolü planlanır. Gerçek kayıt için ayrıca kart bazında kullanıcı onayı gerekir. Pilot sonucu taklit model başarısıyla birleştirilmez.

## Değişmez veri güvenliği

Şema8; açık kullanıcı Kaydet onayı; DRAFT-ONLY; hakediş snapshot/double claim; NaN/Infinity/NULL; boş fiyatın sıfıra çevrilmemesi; ticketKey/işlem kimliği ve mükerrer kayıt; imzasız signed PDF yasağı; bütçe/izin/iptal/90 saniye; PR327/328/329 korumaları korunur. Ana SAHAPRO, merkezi eşitleme ve uzak kayıt altyapısı değiştirilmedi. Gerçek işletme IndexedDB’sine veya yedeğine dokunulmadı. Testlerin IndexedDB yazıları yalnız izole TEST profillerindedir.

Yükseltme testi f79760ff/v3.10.59→aday SW: kayıt/meta/taslak/ek baytları birebir korunur, yeni hibrit modül dahil27 varlık kontrol edilir, servis çalışanı ve offline yeniden açılış geçer. Önceki v3.10.57→aday test ve resmî tarihsel yükseltmeler ayrıca çalışır. Taslak normalleştirmesi, diskteki eski kaydı kendiliğinden yeniden yazmaz.

## Tam kapanış

Tam Node/tarayıcı/CI sonuçları,47 yeni kontrolün çıktıları,43 dosyanın çözüm envanteri, performans örnekleri ve açık engeller son bölümde raporlanır. Tüm zorunlu kapılar ve revize edilmiş kriterler yeşil olmadan REVIEW_READY_DRAFT bildirilmez. Merge veya yayın yapılmaz.

## Kapanış envanteri (7 Aralık 2026)

| Dosya | Resmî kapı | ff9 / Aşama1 | Son aday | Neden / düzeltme |
|---|---|---|---|---|
| birlesik.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog fixture; localhost izole katalog eklendi. |
| bos_sonuc.py | Hayır | Başarısız / Başarısız | Açık | Eski data-refine seçicisi; güncel boş yanıt/review yolu farklı, test açık. |
| business_priorities.py | Hayır | Başarısız / Başarısız | Geçti | Gerçek ürün: commit sonrası yenileme açık paneli kapatıyordu. Seçili badv durumu korunur; özgün test geçti. |
| critic_photos.py | Hayır | Başarısız / Başarısız | Açık | TEST katalog sonrası eski driver-photo kart/ek seçicisi bekliyor; açık. |
| customer_fuel_chart.py | Hayır | Başarısız / Başarısız | Geçti | Veri çizimi ile dönem seçimi restore arasında readiness yarışı; değişmeyen assert öncesi hazır olma beklendi. |
| denetim.py | Hayır | Başarısız / Başarısız | Açık | İzole katalog eklendi; eski kapsamlı test 200s sınırında tamamlanmadı, başarı sayılmadı. |
| driver_bundle.py | Hayır | Başarısız / Başarısız | Açık | Çift paket dedup ürün düzeltmesi yapıldı; sonraki eski driver-share-clean UI seçicisi açık. |
| driver_import.py | Hayır | Başarısız / Başarısız | Açık | TEST katalog sonrası maintenance aktarımı -1; fuel/expense/work 2 fakat bakım yolu açık; imza/korumalar gevşetilmedi. |
| driver_fast_share.py | Hayır | Başarısız / Başarısız | Açık | Eski driver-share-go UI seçicisi; açık. |
| driver_pdf.py | Hayır | Başarısız / Başarısız | Geçti | Gerçek ürün: aynı paketin iki seçimi dedup öncesi reddedilir. Aynı TEST baseline kanıtı eski çift-paket hatasını üretir; aday geçti. |
| driver_transfer.py | Hayır | Başarısız / Başarısız | Açık | TXT başlığı düzeltildi; sonraki eski driver-share-text seçicisi açık. |
| field_stream.py | Hayır | Başarısız / Başarısız | Açık | TEST katalog sonrası eski stream-kind seçicisi; açık. |
| fiyat_secim.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; izole fixture ile fiyat assertionları geçti. |
| geri_donus.py | Hayır | Başarısız / Başarısız | Açık | Eski test ham DB farkıyla geri alma bekliyor; güncel kendi yazma kaydı şartı reddediyor. Güvenlik korunur, eski fixture açık. |
| gorunum.py | Hayır | Başarısız / Başarısız | Açık | TEST katalog sonrası geçersiz tarihli fixture güncel tarih korumasınca reddediliyor; assertion gevşetilmedi. |
| hakedis_price_probe.py | Evet, --require-fixed | Geçti / Geçti | Geçti | Resmî kapı --require-fixed ister. Doğru mod baseline ve adayda geçti; varsayılan eski açığı bekler. |
| is_pano.py | Hayır | Başarısız / Başarısız | Açık | Eksik fixture/undefined id; pano testi bağımsız açık. |
| islem.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| kabul122.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| kismi.py | Hayır | Başarısız / Başarısız | Açık | Eski fixture/işlem akışı beklentisi; açık, finans eşiği değişmedi. |
| mazot.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| odeme.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| metraj.py | Hayır | Başarısız / Başarısız | Açık | Eski job_extra UI seçicisi; açık. |
| pano.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| parts_ledgers.py | Hayır | Başarısız / Başarısız | Açık | Ek readiness güçlendirildi; sonraki eski yedek-parça navigasyonu açık. |
| pdf_history.py | Hayır | Başarısız / Başarısız | Geçti | Geçersiz kısa PDF yerine deterministik geçerli TEST PDF; tüm özgün içerik/finans assertionları geçti. |
| pdf_workflow.py | Hayır | Başarısız / Başarısız | Geçti | Geçersiz kısa PDF yerine geçerli ayrı hashli TEST PDF varyantları; geçti. |
| research_integrity.py | Hayır | Başarısız / Başarısız | Açık | Eski bozuk dosya fixture güncel içerik doğrulamasınca reddediliyor; güvenlik gevşetilmedi. |
| review_consistency.py | Hayır | Başarısız / Başarısız | Açık | Eski PDF ek düğmesi data-attn seçicisi; açık. |
| safe_form_save.py | Hayır | Başarısız / Başarısız | Açık | Eski kayıt feedback seçicisi/metni; açık. Güncel güvenli kayıt kapısı ayrı resmî testlerde sınanır. |
| santiye_birlestir.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| shared_dump_migration.py | Hayır | Başarısız / Başarısız | Açık | Sabit eski sürüm/değer beklentileri geçmiyor; kayıt/fotoğraf/bakiye alt kontrolleri geçse de dosya açık. |
| sim.py | Hayır | Başarısız / Başarısız | Açık | İlk URL-as-seed koşusu CLI yanlışıydı. Doğru seed7 baseline ve adayda eksik isimli TEST katalog fixture ile başarısız; simülasyon başarılı denmez. |
| sofor.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| sofor_cikis.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| ses.py | Hayır | Başarısız / Başarısız | Açık | Eski data-answer/data-speak seçicisi; açık. |
| t105.py | Hayır | Başarısız / Başarısız | Açık | Bozuk eski dosya fixture içerik doğrulamasınca reddediliyor; güvenlik korunur. |
| tarama.py | Hayır | Başarısız / Başarısız | Geçti | Bulut kopmasında sunucu öldü; yeniden doğru sunucuda 131 ekran, 0 sorun geçti. |
| telefon.py | Hayır | Başarısız / Başarısız | Geçti | Eksik TEST katalog; fixture ile geçti. |
| ultimate.py | Hayır | Başarısız / Başarısız | Açık | Eski data-overview-home seçicisi; açık. |
| ultimate_offline.py | Hayır | Başarısız / Başarısız | Açık | İlk deneme bulut kopması connection-refused. Sunucu tekrarında gizli assistant-guide görünür bekleniyor; eski UI testi açık. |
| yedek_matris.py | Hayır | Başarısız / Başarısız | Açık | Eksik eski katalog fixture/undefined id; açık. |
| yonetim.py | Hayır | Başarısız / Başarısız | Açık | TEST katalog sonrası null textContent/ekran seçicisi; açık. |

216 mevcut kök tarayıcı dosyasının tamamı denendi: son doğrulanmış sonuç **191 geçti / 25 açık**. Bu dosya sayısıdır, senaryo sayısı değildir. 43 eski dosyadan 18 geçti; kalanların her biri yukarıda gerekçelidir. Yeni ürün/regresyon testleri ayrıca sonuç ekinde gösterilir. Bulut bağlantısının kesildiği tarama192/216 sonunda diskten devam ettirildi; erken87 dosya son kodda yeniden çalıştırıldı, kalan24 tamamlandı. CLI farklı olan sim/iki eski upgrade ve kendi tarihsel sunucusunu kuran prove_confidence_photo doğru komutlarla ayrıca tekrarlandı; yanlış adaptör sonuçları ürün hatası olarak sayılmadı.

Yeni tespit edilen gerçek Öncelikler hatasında `installRecordRefresh` seçili panel durumunu korumuyordu. `js/record-refresh.js` içindeki seçili görünüm snapshot’ına badv eklenmesiyle özgün business_priorities testi tüm finans/kayıt/değişmezlik assertionlarıyla geçti. Müşteri dönem grafiği ve redteam açılışında yalnız hazır olma beklenir; assertion kaldırılmadı. work_fuel_refresh ilk yoğun koşuda dönem restore yarışında takıldı; değiştirilmemiş test son koşuda geçti.

**Node:**256/256 (son tam tekrar). **Sözdizimi:**300/300 JS. **Yükseltme:** f797→aday, eski schema7 ve review-notes yükseltmeleri doğru CLI ile geçti; kayıt/meta/taslak/ek baytları ve offline açılış korunur. Gerçek Gemini çağrısı0.

### Isınmış süre ve ayrılan heap

| Mod | Aşama1 ms | Aşama2 ms | Aşama1 ayrılan heap | Aşama2 ayrılan heap |
|---|---:|---:|---:|---:|
| single | 133.28 | 121.57 | 7337560 | 5210896 |
| frozen_batch | 175.79 | 170.57 | 9220752 | 22108840 |
| offline_batch | 298.08 | 184.2 | 12141752 | 13572920 |
| hybrid_batch | 297.55 | 153.39 | 10907240 | 12976048 |

3 ısınma +7 örnek/hücre, aynı süreçte dönüşümlü ölçüm. Hibrit Aşama1 karşılığı eski offline yoludur. Süre iyileşti; frozen/offline/hibrit allocation bazı hücrelerde yükseldi. Daha düşük retained RAM veya peak RSS iddiası yoktur. İlk yoğun taramada offline1243.78→1332.78ms gerilemesi gözlendi; bu ayrı yük koşuludur ve durağan ölçümle karıştırılmadı. Ham örnekler test JSON ekindedir.

### Açık engeller ve teslim

28/38 ileri hedefi sağlanmadı; kaynaksız müşteri rolü ve malzeme için3 oracle alanı otomatik doldurulmadı. Bu3 alan hazır kartlarda sessiz yanlış değildir, incelemede tutulur. Güncel üretim26/38 ve1 gereksiz soru hedefi sağlanır; eski dondurulmuş15/38 korunur. Kalan bağımsız tarayıcı dosyalarının hepsinin geçtiği iddia edilmez. Resmî yayın kapısı final SHA üzerinde tamamlanana kadar bekleyen olarak gösterilir. **PARTIAL; REVIEW_READY_DRAFT değil.**

Taslak PR: https://github.com/tahirtoprak976-sketch/sahapro-cep-temp/pull/331 . Kaynak aşama başı:790ba16d1066bec2deaa2fea0e4680fc21356c0f; final teslim SHA ve CI sonucu PR/son kapanış notunda belirtilir. Yeni modül, yönlendirme, source/schema geçici sözleşmesi, task temizleme, matcher/parser optimizasyonu, soru gruplama, iki UI ürün düzeltmesi, izole fixture/testler, SW asset/cache ve bütünlük hashleri değişti; veri şeması veya uzak kayıt değişmedi.
