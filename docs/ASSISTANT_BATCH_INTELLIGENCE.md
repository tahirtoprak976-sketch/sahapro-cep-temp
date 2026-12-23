# WhatsApp Batch Intelligence & Source Integrity

Durum: **PARTIAL — taslak inceleme; merge/yayın yetkisi yok.**

Taslak PR: https://github.com/tahirtoprak976-sketch/sahapro-cep-temp/pull/331

Uygulama commit SHA: `f79760ff829696dc8626aab460da1dd644855b80` (ilk uygulama: `14b6ba4b8df33059f5b5dd477a91c17dcda0cf62`). Rapor commit’i PR geçmişinde ayrıca görünür.

## Kaynak ve kapsam

Referans PR #327 / `416c64918b13f9e8405d6385bfce126c351c92d1` / v3.10.57. Güncel dal doğrulandı ve aday `ff9b588c9b3aa3d6c88cacaf407a69e174e617c0` / v3.10.59 üzerinden açıldı. #329’daki yakıt alınmayan günün litre hakedişi ve #328’deki manuel birimler korundu. Ana SAHAPRO, merkezi eşitleme ve uzak kayıt altyapısına değişiklik yapılmadı. APP_VERSION 3.10.59, şema8 kalır. Servis çalışanının aday önbelleği farklıdır; bu yayın yapılmış demek değildir.

20 mesaj /38 beklenti, records, fixture, dondurulmuş cevaplar ve ölçüm/puanlama kodu değiştirilmedi. Bütün ölçümler TEST/takma adlı kaynakla, gerçek model isteği olmadan yapıldı. Bu görevde işletmenin gerçek IndexedDB kaydı açılmadı veya düzeltilmedi.

## Baseline ve ölçüm sözleşmesi

İstenen yedi komut değişiklik öncesinde başarıyla çalıştırıldı: `assistant-real-messages.test.mjs`; `measure.mjs --report`; `--batch --report`; `diagnose-real.mjs`; `--offline --batch --report`; `--photos`; `assistant-gold/run.mjs --report`. CLI sözleşmesi kaynakta doğrulandı. Önce raporları `/tmp/solo-before-*.json` altında, komut/çıkış/süreler `/tmp/solo-batch161-before/commands.json` altında tutuldu. Sonra aynı değişmemiş ölçüm kullanıldı.

| Ölçüm | Önce | Aday | Yorum |
|---|---:|---:|---|
| Dondurulmuş toplu hazır doğru |15/38|15/38|25 hedefi sağlanmadı; yanlış model tarihleri otomatik onaylanmadı|
| Dondurulmuş tekil hazır doğru |25/38|26/38|Telefonun birim/tür kanıtı korunuyor|
| Güncel offline toplu hazır doğru |25/38|26/38|Gerçek çevrimdışı okuyucu; Gemini yok|
| Dondurulmuş toplu gereksiz soru |14|13|11 tarih +2 malzeme sürüyor|
| Tekil / offline gereksiz soru |3 /3|2 /2|Tür için gereksiz soru kalktı|
| Gerçek mesaj setinde yanlış alan |3|3|Üçü de işaretsiz; sessiz yanlış yok|
| Eksik /fazla kart |0 /0|0 /0|Her iş bağımsız kart|
| 38 kartta kaçırılan zorunlu soru |0|0|Gizlenen zorunlu soru yok|
| Sessiz yanlış /para tahmini /zorunlu işaret ihlali |0 /0 /0|0 /0 /0|Güvenlik kapıları korundu|
| Fotoğraf/tarih seti |1/4 hazır,0 hata|1/4 hazır,0 hata|Çelişkiler işaretsiz|
| Sentetik63 hazır doğru |24/63|24/63|Mevcut eksikler çözülmüş sayılmaz|

Eksik kart, fazla kart, işaretsiz doğru kart ve yanlış alan ayrı sayılır. Doğru değerleri bulunan ama çelişki nedeniyle işaretsiz kalan bir kart, eksik kart değildir. Yanlış alan ölçümü, işaretsiz kartları da kapsar;3 sayısını gizlemek için yalnız hazır kartlar filtrelenmedi. Sentetik63’te bilinen kaçırılmış sorular da bu değişiklikle giderildi sayılmaz.

## Kök nedenler ve üretim zinciri

1. Eski `linesFor` yalnız dar köşeli başlık kalıbını tanıyordu. Dışa aktarım/tarih-önce/saat-önce biçimleri bağımsız kaynak sınırı olamıyordu. Yeni `whatsapp-source-blocks.js:8–28` başlığı, göndereni, özgün karakter aralıklarını ve input-içi geçici kimliği ayırır. `assistant-source-context.js:60` bunu kaynak satırlarına çevirir. Bilinmeyen gönderen de önceki göndereni keser. Tarih satırı aday miktarı olmaz; dün/evvelsi gün kendi başlığına göre çözülür.
2. `prepareSourcePlan` eski benzer-alıntı/miktar sıralamasını mesaj blokları arasında yapabiliyordu. `assistant-source-context.js:151–176` artık önce telefonun doğruladığı tek kaynak kapsamını ister. Eşit puanda seçim yok; kullanılan öneri tekrar eşleştirilmez. Aynı metni farklı kişiler yazdıysa telefon adayları ayrı korunur. Kapsamsız/paralı belirsiz öneri otomatik hazır olamaz ve kaynak sorusu gösterilir.
3. `prepareSourcePlan` içindeki `dateMismatch` kontrolü (`assistant-source-context.js:182`) **korundu**. Dondurulmuş v3.10.00 önerilerinde birçok devam satırı ilk mesajın29Ekim tarihini taşıyor. Mevcut güvenlik testi, doğru telefon tarihi bulunduğunda bile yanlış model tarihinin işaretsiz kalmasını istiyor. Bu eski hatayı düzeltilmiş öneri gibi sunmak veya çelişki testini gevşetmek yapılmadı. Model öncesi `sourceContextHints` artık kapsam/range/geçici ID taşır; gerçek Gemini’de hatanın azalması ayrıca ölçülmelidir.
4. Genel `annotateConfidence` birim/tür değerlendirmesi daha önceki telefon kanıtını sonradan geçersiz kılıyordu. `assistant-confidence.js:194` yalnız aynı değeri doğrulayan telefon kanıtını yeniden uygular; tarih/fotoğraf çelişkisi, reddedilmiş eşleşme ve belirsiz araç geçersiz kılınmaz. Tekil/offline bir ek doğru kart ve bir gereksiz soru iyileşmesi buradan gelir.
5. Bilinmeyen yeni makineden sonraki miktarla başlayan satır, tek zimmete yeniden düşebiliyordu. `sourceCandidates` araç bağlamını keser ve devam satırında da bilinmeyen aracın engelini korur. `assistant-core.js:679,890` eski araç kimliğini taşımaz. Tam plaka farklı araç adına rağmen yerel kesin kanıt olabilir. Pasif kart ve reddedilmiş alias testleri eklendi.
6. Global mesaj, başka satırın sayı/para/kişi kanıtını sağlayabiliyordu. `assistant-core.js:444,859` telefon kaynağı bulunan iş/yakıt için kendi bloğunu kullanır. Aynı mesajdaki meşru devam bağlamı korunur; blok/gönderen/tarih/araç değişiminde ilgili bağlam sıfırlanır.
7. Dağılım yalnız `1 tanesi` biçimini okuyordu. `assistant-source-context.js:131` ayrıca `biri … biri …` dağılımını, alt miktar toplamı ana miktara eşitse ayrı kartlara ayırır. Fiyat ve süre üretilmez.
8. `confidenceReady`, `draftMissing`, soru kuyruğu ve seçim kontrollerinin alan sözleşmeleri farklıydı. `assistant-field-validation.js:3–33` altı durumu ve sonlu/pozitif değer kontrolünü ortaklaştırır. Dolu ama doğrulanmamış isteğe bağlı fiyat, soru kuyruğundan kaybolmaz. `assistant-questions.js` kaynak kimliğiyle gruplayarak offline farklı mesajların yerel blok1 çakışmasını önler. `offline-whatsapp.js` kaynak kanıtını tam girdinin bloğuna yeniden bağlar.
9. Sözleşmeye dahil, süresiz yükleme ücretli miktar eksiği gibi görünüyordu. Gerçek sözleşme kontrolü korunur; soru görünümünde isteğe bağlı süre ve sıfırdan süre/ücret üretilmediği açıklanır. Kaydetme aşamasındaki mevcut pozitif miktar ve onay gerekliliği değişmez.

## Üç yanlış alan: neden, güvenli sonuç ve engel

| Kart | Yanlış alan | Kaynak /neden | Aday sonucu |
|---|---|---|---|
|r09/1|müşteri: beklenen `new:İmrek Mustafa`, doğrulanan boş|Kayıtsız küçük harfli kişi/yer ifadesinin müşteri rolünü kanıtlayan kart/alias yok. `sourceCandidates` kayıtlı eşleşme arıyor; `nameInMessage` bu küçük harfli adı güvenle ayıramıyor.|Müşteri sorusu ve işaretsiz kart korundu. Alan çözülmedi.|
|r17/1|malzeme: beklenen hafriyat, doğrulanan boş|Ham kaynak yalnız `Cerahpaşa 1 sefer şantiye` diyor. İlgili kayıtlı şantiyede malzeme kuralı yok.|Başka mesajdaki hafriyat bu bloğa taşınmadı. Malzeme sorusu korunuyor.|
|r17/2|malzeme: beklenen hafriyat, doğrulanan boş|Ham kaynak `1sefer boluca dökum peşın ... gönderdi`; malzeme yazmıyor.|Döküm yeri tek başına malzeme kanıtı sayılmadı; sorulu ve işaretsiz.|

Bu üçü çözülmüş gösterilmedi. Güvenli ilerleme; açık yeni müşteri rolü, kullanıcı cevabı veya onaylı şantiye/malzeme kuralı gerektirir. Beklentiyi, fixture’ı, dondurulmuş cevabı veya skorlayıcıyı değiştirmek çözüm değildir.

## 14 gereksiz soru tek tek

| No | Alan | Kartlar | Aday sonucu |
|---|---|---|---|
| 1 | date | r05/2, r05/3 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 2 | date | r09/2, r09/3 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 3 | date | r13/1 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 4 | date | r13/2 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 5 | date | r13/3 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 6 | date | r14/2 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 7 | date | r16/2, r16/3 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 8 | date | r17/2, r17/3 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 9 | date | r18/2 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 10 | date | r04/2 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 11 | date | r19/3 | Sürüyor: dondurulmuş model tarihi çelişkisi korunuyor |
| 12 | work_type | r09/3 | Kaldı: telefonun tür/birim kanıtı korunuyor |
| 13 | material | r17/1 | Sürüyor: kaynakta malzeme yok |
| 14 | material | r17/2 | Sürüyor: kaynakta malzeme yok |

## 38 kart tek tek

| Kart | Tür | Önce | Sonra | Yanlış alan | Sorular |
|---|---|---|---|---|---|
| r01/1 | work | Hazır | Hazır | — | — |
| r02/1 | work | Hazır | Hazır | — | — |
| r03/1 | work | İnceleme | İnceleme | — | vehicle |
| r04/1 | work | Hazır | Hazır | — | — |
| r04/2 | fuel | İnceleme | İnceleme | — | date |
| r05/1 | work | Hazır | Hazır | — | — |
| r05/2 | work | İnceleme | İnceleme | — | date |
| r05/3 | work | İnceleme | İnceleme | — | date |
| r06/1 | work | Hazır | Hazır | — | — |
| r07/1 | work | Hazır | Hazır | — | — |
| r08/1 | work | İnceleme | İnceleme | — | date |
| r09/1 | work | İnceleme | İnceleme | customer | customer |
| r09/2 | work | İnceleme | İnceleme | — | date |
| r09/3 | work | İnceleme | İnceleme | — | date |
| r10/1 | work | Hazır | Hazır | — | — |
| r10/2 | work | İnceleme | İnceleme | — | quantity |
| r11/1 | work | Hazır | Hazır | — | — |
| r12/1 | work | İnceleme | İnceleme | — | quantity |
| r12/2 | fuel | Hazır | Hazır | — | — |
| r13/1 | work | İnceleme | İnceleme | — | date |
| r13/2 | work | İnceleme | İnceleme | — | date |
| r13/3 | work | İnceleme | İnceleme | — | date |
| r13/4 | work | Hazır | Hazır | — | — |
| r14/1 | work | Hazır | Hazır | — | — |
| r14/2 | work | İnceleme | İnceleme | — | date |
| r15/1 | fuel | Hazır | Hazır | — | — |
| r16/1 | work | Hazır | Hazır | — | — |
| r16/2 | work | İnceleme | İnceleme | — | customer, date |
| r16/3 | work | İnceleme | İnceleme | — | customer, date |
| r17/1 | work | İnceleme | İnceleme | material | material |
| r17/2 | work | İnceleme | İnceleme | material | date, material |
| r17/3 | fuel | İnceleme | İnceleme | — | date |
| r18/1 | work | Hazır | Hazır | — | — |
| r18/2 | work | İnceleme | İnceleme | — | date |
| r19/1 | work | İnceleme | İnceleme | — | quantity |
| r19/2 | work | İnceleme | İnceleme | — | vehicle, customer |
| r19/3 | fuel | İnceleme | İnceleme | — | vehicle, date |
| r20/1 | work | Hazır | Hazır | — | — |


Tam değer/ham öneri/telefon kanıtı/güven/bloker/soru karşılaştırması: [38 kartın JSON izi](ASSISTANT_BATCH_INTELLIGENCE_CARDS.json). Bu yalnız mevcut TEST/takma adlı fixture verisidir; geçici kaynak kimlikleri iş kaydı veya tanılama raporuna yazılmaz.

## Değişen dosyalar ve gerekçe

| Dosya | Gerekçe |
|---|---|
| `js/whatsapp-source-blocks.js` | Saf kaynak başlığı/satır/aralık ayrıştırıcısı; özgün Unicode/CRLF/boşluk aralıkları |
| `js/assistant-source-context.js` | Kaynak kapsamı, eşleştirme, tarih, araç engeli, bağımsız dağılımlar ve model öncesi kanıt |
| `js/assistant-core.js` | Doğrulamayı telefon bloğuyla sınırla; bilinmeyen/pasif/reddedilmiş kimlikleri durdur |
| `js/assistant-field-validation.js` | Ortak altı durumlu alan sözleşmesi |
| `js/assistant-confidence.js` | Telefon kanıtını koru; hazır olma ve soru durumunu ortaklaştır |
| `js/assistant-questions.js` | Kapsam içi soru grupları ve belirsiz kaynak sorusu |
| `js/assistant-workflow.js` | Ortak alan varlığı kontrolü; kayıt onayı değişmez |
| `js/offline-whatsapp.js` | Yerel blok numaralarını özgün tam girdi kapsamına bağla |
| `js/assistant-review-ui.js` | Sözleşmeye dahil işin isteğe bağlı süre sunumu |
| `sw.js` | İki yeni modülü offline varlık listesine ekle; aday önbelleğini ayır |
| `docs/PERSONNEL_LEGAL_RELEASE.json` | Değişen modüllerin bütünlük hashlerini güncelle |
| Üç yeni Node dosyası | 50 bağımsız/gold kapsamı regresyon kontrolü |
| İki yeni tarayıcı dosyası | Taklit Gemini üretim akışı, mobil ve yükseltme koruma |
| `tools/e2e/bulk_entry.py` | Playwright SW bekleme ifadesini eşdeğer ok fonksiyonu yap; CSP unsafe-eval gereksinimini kaldır; assertion ve eşikler aynı |
| Bu rapor ve JSON ekleri | Ölçüm ve engelleri ayrı, denetlenebilir teslim et |

Üretim zinciri: mesaj motoru / `ai-gemini` → model öncesi kaynak ipuçları → `validatePlan` / `prepareSourcePlan` → telefon doğrulaması → confidence → sorular / taslak inceleme → mevcut açık onay ve kayıt preflight kapısı. Offline okuyucu aynı telefon doğrulamasından geçer. İşletme kayıt şeması genişletilmedi.

## Yeni regresyonlar ve eski sürüm kanıtı

`assistant-source-integrity161.test.mjs`: 40 kontrol; r01–r20 ayrı, ters/sabit tohumla karışık sıra, 5/10/20/50/100 mesaj, aynı miktarlı farklı gönderenler, araç değişimi ve bilinmeyen araç devamı, plaka, dağılım toplamı, göreli tarih, sahte kaynak ID/onay, pasif/reddedilmiş kart, sayısal geçersizlik, mükerrer/tarih kapıları. Aynı test dosyası `TEST_SOURCE_ROOT` ile eski ff9b588 üzerinde **25 geçti /15 başarısız**, aday üzerinde **40 geçti /0 başarısız**. Fixture veya assertion değiştirilerek eski sürüm sonucu üretilmedi.

`whatsapp-source-blocks161.test.mjs`: 4 kontrol; özgün karakter dilimleri, tarih biçimleri/geçersiz başlık sınırı, ortak durumlar ve doğrulanmamış isteğe bağlı fiyatın sorudan kaybolmaması.

`assistant-independent161.test.mjs`: 6 kontrol; gold kataloğundan bağımsız TEST kartları, ayrı şoförler, tarih/litre rolleri, yük olarak tank, çoklu araç, kaynak kimliklerinin serileştirilmemesi, offline soru kapsamı. Toplam **50 yeni Node kontrolü**.

`assistant_source_integrity161.py`: gerçek tarayıcı inceleme akışında taklit Gemini ile iki kaynak, iki tarih/şoför, iki bağımsız kart; 360/390/768 genişlik; mahremiyet maskelemesi ve onaysız işletme yazımı olmaması. Eski ve adayda 1 taklit API çağrısı; bu testin eski sürümde de geçtiği açıkça korunur, yeni düzelmiş hata diye sunulmaz.

`upgrade_batch_intelligence161.py`: v3.10.57/416c649 → aday v3.10.59; test kayıtları, meta, taslak ve eklerin birebir korunması; yeni modüller dahil 26 önbellek varlığı, servis çalışanı ve offline yeniden açılış. Gerçek telefon deposu kullanılmaz.

## Güvenlik ve veri koruma

Ayrıştırıcı yalnız taslak üretir. Modelin `approved` veya kaynak kimliği alanı kullanıcı onayı olamaz; sahte kaynak ID regresyonu bunu kontrol eder. Geçici kanıt Symbol/yerel nesnede tutulur; iş şeması, kalıcı tanılama veya JSON izine kaynak kimliği eklenmez. Kaynak kapsamı belirsizse hazır seçim engellenir.

Şema8, kayıt preflight/transaction, ticketKey/işlem kimliği, mükerrer ve yeniden gönderim, hakediş snapshot/double claim, signed PDF imza, bütçe/izin/iptal/90 saniye/ajan turu kapıları gevşetilmedi. Boş fiyat sıfır yapılmadı; süre yazılmayan işte süre üretilmedi. Gerçek sözleşme kontrolü ve kayıt aşamasının miktar/finans kontrolleri korunur. Fotoğraf/metin ve model/kaynak tarih çelişkisi testleri aynı kalır.

PR327 veri azaltma/maskeleme/geri çevirme dosyaları korunur; tarayıcı taklit akışında maskeleme doğrulandı. Testlerde yalnız TEST ve mevcut takma adlı fixture kullanıldı; gerçek müşteri/personel verisi ve API anahtarı istenmedi/loglanmadı. Ana proje, merkezi eşitleme ve uzak kayıt altyapısı değiştirilmedi. Gerçek Gemini ve fiziksel Android testi **yapılmadı**. Merge, Pages deployment ve canlı yayın **yapılmadı**.

## Performans ve API

Yedi dönüşümlü, ısınmış yerel örneğin medyanı (aynı anda tarayıcı test yükü vardı): tekil 184,04 →259,97 ms; dondurulmuş toplu 248,09 →195,44 ms; offline 469,72 →589,63 ms. Tekil ve offline yavaşladı; genel hızlanma iddiası yok. Kaynak kapsamı indeksi WeakMap ile öneri başına önbelleklenir.

Taklit Gemini mobil üretim senaryosu eski 2,66 sn /aday 1,82 sn, iki tarafta da 1 model turu/istek. Gerçek API çağrısı bütün yerel ölçümlerde **0**. Yerel komutların sıfır model isteği ve bütçe/tur sınırları mevcut testlerde korunur. Bu süreler gerçek Gemini servis performansı veya fiziksel Android ölçümü değildir.

## Kabul matrisi ve açık engeller

| Kriter | Sonuç |
|---|---|
| Toplu hazır doğru ≥25/38 | **Sağlanmadı: 15/38** dondurulmuş cevap; offline 26/38 ayrı ölçümdür |
| Tekil hazır doğru ≥25/38 | Sağlandı: 26/38 |
| Toplu gereksiz soru ≤5 | **Sağlanmadı: 13** |
| Yanlış alan 0 | **Sağlanmadı: 3**; sorulu/işaretsiz |
| Eksik/fazla kart 0 | Sağlandı: 0/0 gerçek38 setinde |
| Kaçırılan zorunlu soru 0 | Sağlandı: gerçek38 setinde0; sentetik63 bilinen engelleri ayrıca sürer |
| Sessiz yanlış /para uydurma /zorunlu işaret ihlali 0 | Sağlandı: gerçek38 setinde0/0/0 |
| Onaysız işletme kaydı yazımı 0 | Testte0; üretim işletme deposuna erişilmedi |
| İleri hedef28/38 ve≤2 soru | **Sağlanmadı** |
| Tüm Node ve tarayıcı testlerinin başarılı olması | Node geçiyor; tam tarayıcı başarısı sağlanmadı (aşağıdaki envanter) |

Bir sonraki güvenli adım; tarih hatası olmayan yeni model önerilerinin mevcut telefon kapsamıyla ölçülmesi ve kalan üç alan için gerçek kanıt/kullanıcı cevabı sağlanmasıdır. Gerçek Gemini denemesi ayrıca açık izin/bütçe gerektirir; bu çalışma bunu yapmadı. Tarayıcı envanterindeki katalog/UI hataları da ayrı giderilmelidir. Başarısız kabul kriterlerini gizlemek için güvenlik kapısı, fixture, eşik veya assertion değiştirilmedi. Son durum **PARTIAL**, REVIEW_READY_DRAFT değildir.

## Node, tarayıcı ve yükseltme sonuçlarının yorumu

Tüm **255 Node test dosyası** çalıştırıldı. İlk tam tur 255/255 başarılıydı. Son üretim dosyalarıyla tekrar turu 254/255: değişmeyen `live-access-core.test.mjs:8` rastgele şifreli metnin son iki karakterini `AA` yaparak ret bekleyen kontrolde bir kez “Missing expected rejection” verdi. Hemen yeniden çalıştırma geçti; eski ff9b588 ve adayda 20’şer ayrı tekrarın tamamı geçti. Bu tek başarısızlık silinmedi; sürekli yeşil veya eski sürümde tekrar üretilmiş gibi sunulmaz. Şifreleme/uzak erişim uygulaması ve testi bu kapsamda değiştirilmedi. **299 JavaScript dosyasının** sözdizimi kontrolü geçti.

Yükseltme senaryosu son kaynak baytlarıyla yeniden geçti: v3.10.57’den aday sürüme mevcut kayıt/meta/taslak/ekler birebir aynı, 26 modül ve servis çalışanı doğru; ağ kapalı yeniden açılış başarılı. Yeni taklit Gemini mobil testi de başarılı; gerçek Gemini/fiziksel Android kapsam dışı kaldı.

Tarayıcı tüm envanter sonuçları ve tekrarlar aşağıdaki JSON’da ayrı tutulur. Eski testlerin hardcoded 8841/8769 portları için aynı TEST uygulamasının yerel sunucuları açıldı; Playwright’ın eksik standart Chromium kurulumu tamamlandı. `bulk_entry.py` içinde yalnız SW bekleme ifadesi ok fonksiyonu yapıldı: aynı koşul, bütün AST assertion’ları ve finansal eşikler aynı; CSP gevşetilmedi. Düzeltilmiş koşulla tüm bulk-entry kontrolleri geçti. Özel gerçek işletme kataloğu, anahtar veya özel kullanıcı deposu test ortamına taşınmadı.

On seçilmiş eski tarayıcı senaryosu ff9b588’de de çalıştırıldı; URL-only uyarlamada assertion’lar aynı doğrulandı. `bulk_entry.py` geçti; `customer_fuel_chart`, `driver_transfer`, `driver_bundle`, `business_priorities`, `critic_photos`, `denetim`, `driver_import`, `fiyat_secim`, `driver_pdf` aynı eski sürümde başarısızdı. Diğer başarısızlıkların tamamı için eski sürüm kanıtı yoktur; bunlar topluca “önceden vardı” diye sınıflandırılmaz. Katalogda bulunmayan `.id` referansları, eski UI seçicileri ve beklemeler ayrıca inceleme gerektirir; assertion kaldırılmadı.

Son üretim commit’i için GitHub `Home and finance integrity` [47705210404](https://github.com/tahirtoprak976-sketch/sahapro-cep-temp/actions/runs/47705210404) **başarılı**: tüm Node dosyaları ve sözdizimi CI’da geçti. Yerel tekrar turundaki tek rastlantısal hata yukarıda ayrıca tutulur. İlk uygulama commit’inin aynı CI kontrolü de başarılıydı. CI sonucu yerel hata geçmişini silmez.

### Tam tarayıcı envanteri

Mevcut **212 Python tarayıcı dosyasının tamamı** çalıştırıldı (dosya envanteri sayısıdır; senaryo sayısı olarak şişirilmez). İlk tam tur **166 geçti /46 başarısız**. 8841/8769 sunucuları ve eşdeğer CSP-safe bekleme düzeltmesiyle üç dosya (`assistant_operations`, `rental_cari`, `bulk_entry`) tekrar geçti. Kalan **43 dosya başarısız**; yeşil sayılmadı. Yeni iki tarayıcı dosyası ayrıca başarılı: toplam denenen envanter214 dosya, tekrarlar sonrasında171 başarılı /43 açık. Hatalar; eksik TEST katalog referansı, eski UI assertion/seçici/beklemeleri ve inceleme gerektiren diğer vakalar olarak ayrıldı. İki Chromium eksikliği kurulumdan sonra tekrar çalıştırıldı; bu dosyalar kalan UI/katalog hataları nedeniyle yine başarısızdır.

Bütün dosya çıkışları, süreleri, tekrarlar, seçilmiş baseline karşılaştırması ve performans örnekleri: [test envanteri JSON](ASSISTANT_BATCH_INTELLIGENCE_TESTS.json). Başarısız dosyaların listesi bu ekin `browser_original_inventory` alanında bulunur; üç başarılı tekrar ayrıca `browser_retries` içindedir. Bu sonuçlar tam regresyonun başarılı olduğu anlamına gelmez. Kabul kriterleri nedeniyle teslim **PARTIAL** kalır.
