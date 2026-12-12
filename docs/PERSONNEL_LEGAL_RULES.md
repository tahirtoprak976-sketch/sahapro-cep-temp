# Hukuki inceleme · 12 Aralık 2026

**Yayın kapısı BLOCKED.** Aşağıdaki çalışma yazılımın hangi kontrolleri yaptığını ve hangi konuların ayrıca doğrulanacağını gösterir. Resmî kurum kopyası eski olabilir. Son değişiklikleri içeren metinle eşleştirme ve kişiye özel hukuki değerlendirme yapılmadan belgeyi kesin işlem için kullanmayın.

## Kontrol edilen resmî kurum belgeleri

12.12.2026 tarihinde Çalışma ve Sosyal Güvenlik Bakanlığından indirilen dosyaların SHA-256 değerleri aşağıdadır. Tarih erişimi ifade eder. Yürürlükteki tüm değişikliklerin doğrulandığı anlamına gelmez.

|Kaynak|SHA-256|
|---|---|
|[4857 İş Kanunu](https://www.csgb.gov.tr/Media/crldhi51/4857-sayılı-iş-kanunu.pdf)|073735dd91dc5c2b98a85aef24b340ee601b6f3463a86499b127bd4cf06ed60d|
|[Yıllık Ücretli İzin Yönetmeliği](https://www.csgb.gov.tr/Media/trddpibj/yıllık-ücretli-izin-yönetmeliği.pdf)|91a3ad0f4eef75953e44024636a1241c195a47cd13e4925422ba40f9c33fcf72|
|[Çalışma Süreleri Yönetmeliği](https://www.csgb.gov.tr/Media/xzsazpw2/iş-kanununa-ilişkin-çalışma-süreleri-yönetmeliği.pdf)|4d0fd9050677252697ed6618319c1b03d79419a6c9ea39aa1b69dba6f6d13f1b|
|[Fazla Çalışma Yönetmeliği](https://www.csgb.gov.tr/Media/gekgpqcm/iş-kanununa-ilişkin-fazla-çalışma-ve-fazla-sürelerle-çalışma-yönetmeliği.pdf)|acd9eb9c1131c5a36e7568bb818478dec672ff2682aca2f42dd591cc8ffa33f2|
|[6331 İSG Kanunu](https://www.csgb.gov.tr/Media/hywpvejh/6331-sayılı-iş-sağlığı-ve-güvenliği-kanunu.pdf)|8f860cb91ab88cf88dc143f9d6bba59c2defe8610fb5a9ee41584c7bda755d30|
|[Bankadan ödeme yönetmeliği](https://www.csgb.gov.tr/Media/0skmsdlr/ücret-prim-ikramiye-ve-bu-nitelikteki-her-türlü-istihkakın-bankalar-aracılığıyla-ödenmesine-dair-yönetmelik.pdf)|533e61016d013f469d5018f589f257e7b11e1350d3b2999f52655a08e3092412|

## Şablon ve kural eşleştirmesi

Bu tablodaki kodlar PERSONNEL_DOCUMENT_TEMPLATES.md ile aynıdır. Kontrol tarihi her satır için 12.12.2026. İş Kanunu kapsamı, işçi niteliği, özel rejim ve daha lehe sözleşme kontrolü her zaman gerekir.

|Şablon|İncelenen maddeler|İşlem ve sınır|
|---|---|---|
|annual, register|4857 m.53–60, yönetmelik m.4, 6–9, 13, 18, 20 ve ek|Bir tam hizmet yılı sonrası 1–5 yıl dahil 14, 5 üstü 15 altı 20, en az 15 yıl 26 gün. 18 dahil altı ve 50 dahil üstü en az 20. Bölünmede anlaşma ve bir parçada en az on gün. Yeraltı, çalışma sayılan süreler, kıdem birleştirmesi ve daha lehe izin ayrıca incelenir. Yönetmelik ekinin tüm sütunları henüz eşdeğer değil.|
|excuse, unpaid|4857 Ek m.2, m.22, 55–56, 74|Evlilik, evlat edinme ve sayılan yakınların ölümünde üç günlük süre karşılaştırılır. Babalık için aşağıdaki teyit gereklidir. Rapor ve mazeret yıllık hakka yüklenmez. Ücretsiz izin irade ve sebebe bağlıdır. Belgeli şehir dışı yıllık izin yol talebinde toplam dört günü aşım uyarısı vardır.|
|attendance, overtime, consent|4857 m.41–47, 63, 66, 68–69. Çalışma Süreleri m.3–5, 9, 11. Fazla Çalışma m.4–5, 7–10|Genel rejimde 45 saat, günlük 11 saat, fazla çalışmada yıllık 270 saat. Sözleşme süresinden 45 saate kadar olan fark ayrılır. Yıllık 240 uyarısı iç kontrol eşiğidir. Ara dinlenmesi dört saate kadar 15 dakika, dört üzeri 7,5 dahil 30 dakika, üstü 60 dakika. Gerçek mola doğrulanır. Yazılı onay, 30 gün önce yazılı geri alma bildirimi, yasak işler ve özel rejimler incelenmeli. Kayıtlı süreler üzerinden ön inceleme yapılır. Ücret yuvarlaması, denkleştirme ve eksik haftalar insan kontrolündedir.|
|advance, payment, account|4857 m.32, 35, 37–38. Banka yönetmeliği m.10–12|Tek hesap hareketi aranır. Hesap belgesi banka dekontu yerine geçmez. Ödeme türü ile tahakkuk ayrılır. Zarar, ceza ve genel muvafakat otomatik borç üretmez.|
|slip|4857 m.37, 41, 46–47, 57|İşveren, dönem, ödeme günü, ekler ve kesintiler muhasebe girdisidir. Bilinmeyen tutar girilmez. Resmî bordro, VUK m.238, 5510 ve vergi doğrulaması mali müşavirde kalır.|
|assignment|4857 m.7, 22, 66. 6331 m.4, 17|Görev yeri, süre ve koşullar belgelenir. Devir veya esaslı değişiklik onayı üretilmez.|
|vehicle, machine, equipment, ppe|6331 m.4, 10, 15–17, 19|Zimmet, gözlemlenen durum ve teslim izlenir. KKD uygunluk, bakım, risk değerlendirmesi, eğitim ve yetki ayrı kontrol edilir. İş ekipmanları ve KKD ikincil mevzuatının son metni ayrıca teyit edilmeli.|
|training|6331 m.15–17|Yer, eğitici, konu, katılım ve süre kaydı. Risk sınıfı ve eğitim yönetmeliği görülmeden geçerlilik uydurulmaz. Sağlık raporunda tanı istenmez.|
|defence, incident|4857 m.19, 25, 38. 6331 m.14|Somut iddia ve olay, yanıt ve deliller. Fesih, kusur, ibraname veya kesinti kararı yok. İş kazası bildirimini bu çıktı karşılamaz.|
|contract, service|4857 m.8–11, 22, 28|Tür, süre ve koşullar ayrı incelenir. Çalışma belgesi için işin türü ve hizmet süresi gerekir. Sözleşme hukukçuya sunulacak taslaktır.|
|folder|4857 m.75, 6331 m.15|Gizlilik, görev amaçlı erişim ve çalışan bazında dosya. KVKK m.4–7, 9–12 kapsamında işleme sebebi, aydınlatma, aktarım, yetki ve imha planı ayrıca denetlenmeli.|

## Çözülmemiş resmî kontroller

- [Konsolide 4857](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.4857.pdf) ve [01.05.2026 Resmî Gazete](https://www.resmigazete.gov.tr/eskiler/2026/05/20260501.htm) zaman aşımına uğradı. Bakanlığın eski PDF'sinde babalık beş gün, depodaki 16.11.2026 kaynak kaydına bağlı mevcut motor 01.05.2026 sonrasında on gün kullanıyor. Bu dal yeni bir süre belirlemedi. Teyit edilene kadar insan incelemesi gerekir.
- Bakanlık banka kopyasında beş çalışan yazıyor. [04.06.2025 değişikliği](https://www.resmigazete.gov.tr/eskiler/2025/06/20250604.htm) yeniden doğrulanamadı. Bu eşik koda eklenmedi. Yaklaşık on kişilik işletmede bankayı tercih edin. Mevcut nakit girişinin teknik olarak açık olması hukuki izin vermez.
- [Diyanet](https://vakithesaplama.diyanet.gov.tr/dinigunler.php?yil=2026) erişimi 403. Depodaki 2026 takvimi ve [2429](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.2429.pdf) eşlemesi yeniden yayımlanmadı. Hafta tatili ve UBGT yıllık izne sayılmaz. Cumartesi ancak belgeli düzene göre seçilir. Yarım gün hesabı ön kontroldür. 2027 için doğrulanmış takvim yok, bilinmeyen yılı normal saymak yasak.
- [6698](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6698.pdf), [5510](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.5510.pdf), yol taşımacılığı ve takograf özel düzenlemeleri, AETR kapsamı ile güncel içtihat bu koşuda tam doğrulanamadı. Sürüş ihlali veya dinlenme uygunluğu fiilî çalışma toplamından çıkarılmaz. Cihaz verisi incelenmeden otomatik uygunluk verilmez.
