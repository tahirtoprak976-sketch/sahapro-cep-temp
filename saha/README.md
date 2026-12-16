# SAHAPRO SOLO • Personel saha pilotu

**Karar** — Bir yönetici ve iki personelle yedi günlük karşılaştırma yapın. Mevcut iş girişini bu hafta aynen sürdürün. Pilotta onaylanan kayıtlar ayrı kalır. SOLO'nun iş, yakıt, müşteri, kasa, banka, ücret ve puantaj kayıtlarına yazma bağlantısı yoktur.

## Bir vardiya nasıl geçer?

1. Yönetici sabah personel, şantiye, planlanan faaliyet, önerilen birim ve geçerli tarihleri kontrol eder. Herkes aynı personel ekranını kullanır. Pilotun ilk görevleri kurulumda tanımlanır. Bu sürümde yönetici ekranından yeni görev açılmaz.
2. Çalışan kendi hesabıyla girer. O gün kullandığı aracı veya makineyi ortak listeden seçer. Birimi kontrol eder ve **o görevde o araçla yaptığı günlük toplamı** gönderir. Aynı gün iş makinesinden kamyona geçerse “Başka araçla iş bildir” ile seferlerini ayrıca girer. Dört seferin ardından bir sefer daha yapıldıysa düzeltme alanına 5 yazılır. Makinenin bildirilen saati personel çalışma süresi yerine geçmez.
3. Çalışan ekranında “Telefonda bekliyor” yazıyorsa yönetici henüz görmemiş olabilir. Bağlantı döndüğünde aynı hesapla açık sayfada eşitleme yapılır. “Onay bekliyor” bildirimin sunucuya ulaştığını gösterir.
4. Yönetici günün eksik görevlerini ve tüm inceleme listesini kontrol eder. Düzeltme isteğinde gerekçe yazar. Çalışan aynı bildirimi yeniden sunar. Yanlış miktarda düzeltme isteyin. Onay ve ret bu pilotta son karardır. Karar öncesi gün ve miktar tekrar gösterilir.
5. Akşam yönetici sonuçları normal iş kayıtlarıyla karşılaştırır. Eksik bildirim devamsızlık veya sıfır faaliyet sayılmaz. Saha notuna ücret, kimlik, telefon, sağlık bilgisi, müşteri sırrı veya parola yazılmaz.

## Görev listesinde olmayan müşteri veya şantiye

1. Personel **Yeni iş bildir** ile müşteri veya alt firma adını, şantiyeyi ve yaptığı işi yazar. Araç, birim ve miktarı seçerek gönderir. Kayıtlı görev olmasa da gönderim yapılabilir. Daha önce giriş yapılmış açık ekranda bağlantı kesilirse iş aynı kişiye ait cihaz kuyruğunda bekler.
2. Yönetici **İnceleme listesi → İncele** ile bildirimdeki özgün adları görür. Kayıtlı müşteri ve ona bağlı şantiyeyi seçer, kayıtlı müşteriye yeni şantiye önerir veya yeni müşteri ve şantiye önerir. Karar boş başlar. Alt firmalar ana firma etiketiyle görünür. Belirsizlikte **Düzeltme iste** veya gerekçeli ret kullanılır.
3. Sunucu seçilen şantiyenin müşteriye ait olduğunu kontrol eder. Aynı adlı kayıt varken yeni kart önerisini durdurur. Benzer yazımlar ve farklı kişilerden gelen tekrarlar için yönetici kontrolü gerekir. Yeni işler planlanan görev sayısını değiştirmez.
4. Çalışan yalnız kendi bildirimlerini ve karar durumunu görür. Pilotun müşteri ve şantiye dizini ile yöneticinin seçtiği kimlikler çalışana gönderilmez. Kayıtlı müşterinin adını yanıt metnine yazarsanız çalışan bu yanıtı görebilir.
5. Karar yalnız pilotta tutulur. Reddedilen veya onaylanan öneriden kendiliğinden müşteri kartı, şantiye, iş, kasa veya borç doğmaz. Yöneticinin dizini kuruluma verilen sınırlı test listesidir. Tüm SOLO kayıtlarıyla otomatik eşitlenmez.

## Elden tahsilat bildirimi

- Görev atanmamış olsa bile her çalışan **Nakit tahsilat bildir** ile ödeyen kişi veya firmayı ve elden aldığı tutarı yazar. Örneğin 3500,25 TL için kutuya 3500,25 girer. Tutar boş gelir, kuruşla saklanır. Alındı kutusunu çalışan kendisi işaretler. Ödeyen ya da tutar değişirse işaret kalkar.
- Bu alan yalnız bugün fiziken alınan nakit içindir. Ödeme sözü, havale veya kart işlemi burada bildirilmez. Sunucu parayı alan kişiyi oturumdan belirler. Ödeyen adı serbest metindir. Müşteri rehberi açılmaz ve otomatik cari eşleştirme yapılmaz.
- Yönetici bildirimi tek tek inceler. Onay nakdin kasaya teslim edildiğini göstermez. Bu pilotta nakit teslimi ve mali kayıtlar mevcut SOLO sürecinde ayrıca takip edilir. Hata varsa yönetici gerekçeyle reddeder ve çalışan doğru tutarı yeniden bildirir. Kararlar olay geçmişinde tutulur.
- Nakit bildirimi internet gerektirir. Ana ekranı yenileyip sonucu kontrol etmeden aynı parayı tekrar bildirmeyin. Aynı çalışan, gün, ödeyen adı ve tutar için ikinci etkin bildirim engellenir. Aynı tutarda gerçekten iki ödeme varsa ayrı kontrol gerekir. İsim farklı yazıldıysa veya iki kişi aynı tahsilatı bildirdiyse sistem her tekrarı saptayamaz.
- Bu değişiklik canlıya kurulmamış pilotun başlangıç SQL dosyası içindir. Eski bir denemede oluşturulmuş tabloların üzerine uygulamayın. Boş, ayrı bir deneme ortamı kullanın.

## Aşamalar ve geçiş koşulları

| Aşama | Yapılacak kontrol | Sonraki aşamaya geçiş |
|---|---|---|
| Yerel prova | Yapay test kayıtları, iki çalışan, yönetici ve izinsiz hesap. Yetkiler, düzeltme, kesinti ve tekrarlı gönderim | Başkasının verisini okuma, mükerrer bildirim ve muhasebe hareketi sıfır |
| Ayrı test ortamı | Supabase Auth, PostgREST ve Realtime ile iki fiziksel Android telefon ve yönetici tarayıcısı. Wi-Fi, mobil veri, ekran kilidi, oturum süresi, yetki iptali, yeniden açılış ve veri geri yükleme | 20 çevrimiçi denemede en az 19'u 5 saniye içinde görünür. Her kesintiden sonra bildirim kimliği başına tek sonuç. Yetki iptalinden sonra sunucudan veri alınamaz |
| 1 ve 2. gün | İki personel sefer ve saat toplamlarını normal yöntemle paralel bildirir | Her akşam her görev için durum açıklanır |
| 3–6. gün | Düzeltmeler, sahadaki bağlantı kesintileri ve günlük kapanış takibi | Açıklanamayan fark ve kayıp sıfır. Geciken iletiler ayrıca incelenir |
| 7. gün | Yönetici normal kayıtlarla karşılaştırır ve ekibi dinler | Yetki ihlali, kayıp, mükerrer kayıt ve açıklanamayan fark yoksa önce beş, sonra yaklaşık on kişiye kademeli geçiş değerlendirilir |

Yetki ihlalinde pilotu durdurun, üyeliği ve oturumları kapatın, kayıtları inceleme için koruyun. Eski yöntemle çalışmaya devam edin. Saha onayını SOLO'ya aktarma ileride ayrıca incelenmelidir. Kaynak kimliği, tekrar önleme ve ikinci yönetici kontrolü doğrulanmadan otomatik aktarım açılmaz.

## Erişim ve veri sınırları

- Uygulamanın giriş sayfası bir HTTPS adresinde bulunabilir. Bağlantıya sahip olmak yetki vermez. Her çalışana ayrı hesap verilir. Kayıt olma kapalıdır. Aynı kullanıcıyı veya parolayı ekip grubunda paylaşmayın. Yönetici yetkisi yalnız sunucudaki eşleştirmeden gelir.
- Supabase Auth kimliği ile mevcut SOLO personel kimliği bire bir eşleştirilir. Araç zimmeti aranmaz. Pilot listesine eklenen bütün etkin araçlar herkese açıktır. Bir çalışan başka çalışanın şantiyesini veya bildirimlerini göremez. Araç seçimi sürüş yetkisi veya mesleki yeterlilik onayı vermez. Filo ve personel durumu değişirse pilot listesi ayrıca güncellenir. Eski görevin sahibini değiştirmeyin.
- Veriler özel şemada tutulur. Uygulama rollerinin tabloya doğrudan erişimi yoktur. Yetki kontrolü her komutta yapılır. Realtime yalnız alıcı kimliği ve değişiklik sayacı taşır. Açık ekran bağlantı yenilendiğinde ve dakikada bir de kontrol eder. Kapalı telefona bildirim gönderilmez.
- Sunucu günün tarihini İstanbul saatinde belirler. Her görev, araç ve gün için tek toplam tutulur. Aynı komut kimliği ve içerik önceki sonucu döndürür. Çelişen içerik ve eski sürüm reddedilir. Sonuç geçmişi görev bildirimlerinden ayrı olay tablosundadır.
- Oturum sekmeye, bekleyen gönderimler o tarayıcıdaki hesap kimliğine bağlıdır. Açık görevde kesinti sırasında gönderim kuyruğa alınır. İlk giriş ve yeniden açılışta görev yükleme için ağ gerekir. Cihazdaki bekleyen veri uygulama tarafından ayrıca şifrelenmez. Kişisel ekran kilitli cihaz kullanın. Çıkış, kuyruğu silmez. Tarayıcı depolamasını temizlemek gönderilmemiş bilgiyi kaybettirir.
- Erişim iptalinde yönetici ilgili üyeliği solo_field.access içinde enabled=false yapar ve Auth oturumlarını kapatır. Yeni çağrı reddedilir. Çevrimdışı açık ekrandaki eski bilgiler ve bekleyen kopyalar uzaktan silinemez. Cihaz tesliminde kuyruk ve tarayıcı verisi kontrol edilir.
- Gerçek kullanımdan önce kurumun veri sorumlusu erişim, KVKK aydınlatması, barındırma bölgesi ve aktarım şartları, saklama süresi, yedekleme ve silme planını onaylamalıdır. Bu sürüm otomatik silme yapmaz. Ücret ve kapasite sınırları pilot öncesi kontrol edilir.

## Teknik prova

Node 24, Python 3, Playwright 1.62 ve Chromium gerekir. Komutları saha klasöründe çalıştırın.

```sh
npm ci
npm test
python3 -m venv /tmp/solo-saha
/tmp/solo-saha/bin/pip install playwright==1.62.0
CHROMIUM=/usr/bin/chromium /tmp/solo-saha/bin/python tests/mobile.py
npm audit
```

Tarayıcı deneyi 360 × 800 çözünürlükte dört ayrı oturum açar. Ekran görüntüleri dist/evidence altına yazılır. Gerçek PostgreSQL kuralları PGlite içinde çalışır. Auth, PostgREST ve Realtime için yalnız yerel test sunucusu kullanılır. PGlite tek bağlantılı olduğundan bağımsız sunucu oturumları arasındaki yarış ayrıca test edilmelidir. Test sunucusu ve test derlemesi yayımlanmaz.

## Ayrı test kurulumu

1. Yalnız yetkilendirilmiş ve izole bir SOLO deneme projesinde kullanıcı kaydını ve anonim girişi kapatın. PostgREST'e solo_field şemasını açmayın. Realtime yayını için yalnız public.solo_field_signal gereklidir. Mevcut canlı sistemin migration dizini bu paketi çalıştırmaz.
2. Önce db/pilot.sql dosyasını boş pilotta bir kez uygulayın. SQL aynı adlı nesneler varsa durur. Deneme hesaplarını yönetici üzerinden oluşturun, doğrulayın ve her hesaba bağımsız giriş imkânı tanımlayın. Parola kurtarma ve davet bağlantısı bu istemcide uygulanmadı.
3. tests/roster.json örneğindeki sentetik UUID ve tarihleri test ortamı ile eşleştirin. İlgili personel, araç, müşteri ve şantiye için yalnız listelenen alanları alın. Müşteri eşleştirmesi için ana firma bağlantılarını ve şantiyenin müşteri kimliğini koruyun. Görevsiz denemede tasks alanına boş liste verilebilir. Tam yedeği kullanmayın. Girdi ve çıktıyı depoya eklemeyin. Aşağıdaki komut yalnız SQL üretir. Çıktıyı yönetici inceler. Mevcut üyeliklerin üzerine yazmaz.

```sh
node provision.mjs < tests/roster.json
```

4. FIELD_URL ve FIELD_PUBLISHABLE_KEY ortam değişkenlerini ayrı test projesinden verip npm run build çalıştırın. İstemciye yönetici veya service_role anahtarı konulmaz. Yalnız dist/app içeriği, ana SOLO ile aynı tarayıcı depolamasını paylaşmayan ayrı HTTPS kökünde kullanılır. Barındırma katmanında çerçeve içine alınmayı engelleyin ve kaynak haritaları, ayar dosyaları ve test kodunu yayımlamayın. Vercel zorunlu değildir. Ticari iç kullanım için barındırma koşulları önceden doğrulanmalıdır.
5. Önce takma adlı hesaplarla gerçek yetki, kesinti ve kurtarma sınamalarını tamamlayın. Bu taslak bir yayın talimatı veya canlı kabul kaydı değildir.
