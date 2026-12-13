# Hukuki inceleme · 12 Aralık 2026

**12 Aralık ilk incelemesi. 13 Aralık güncellemesi aşağıda önceliklidir.** Aşağıdaki çalışma yazılımın hangi kontrolleri yaptığını ve hangi konuların ayrıca doğrulanacağını gösterir. Resmî kurum kopyası eski olabilir. Son değişiklikleri içeren metinle eşleştirme ve kişiye özel hukuki değerlendirme yapılmadan belgeyi kesin işlem için kullanmayın.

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
|excuse, unpaid|4857 Ek m.2, m.22, 55–56, 74|Evlilik, evlat edinme ve sayılan yakınların ölümünde üç günlük süre karşılaştırılır. Babalık için aşağıdaki 7578 değişikliği geçerlidir. Rapor ve mazeret yıllık hakka yüklenmez. Ücretsiz izin irade ve sebebe bağlıdır. Belgeli şehir dışı yıllık izin yol talebinde toplam dört günü aşım uyarısı vardır.|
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

- [Konsolide 4857](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.4857.pdf) ve [01.05.2026 Resmî Gazete](https://www.resmigazete.gov.tr/eskiler/2026/05/20260501.htm) zaman aşımına uğradı. Bakanlığın eski PDF'sinde babalık beş gün, depodaki 16.11.2026 kaynak kaydına bağlı mevcut motor 01.05.2026 sonrasında on gün kullanıyor. Bu dal yeni bir süre belirlemedi. Aşağıdaki TBMM kontrolünde değişiklik ve yürürlük tarihi doğrulandı.
- Bakanlık banka kopyasında beş çalışan yazıyor. [04.06.2025 değişikliği](https://www.resmigazete.gov.tr/eskiler/2025/06/20250604.htm) yeniden doğrulanamadı. Bu eşik koda eklenmedi. Yaklaşık on kişilik işletmede bankayı tercih edin. Mevcut nakit girişinin teknik olarak açık olması hukuki izin vermez.
- [Diyanet](https://vakithesaplama.diyanet.gov.tr/dinigunler.php?yil=2026) erişimi 403. Depodaki 2026 takvimi ve [2429](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.2429.pdf) eşlemesi yeniden yayımlanmadı. Hafta tatili ve UBGT yıllık izne sayılmaz. Cumartesi ancak belgeli düzene göre seçilir. Yarım gün hesabı ön kontroldür. 2027 için doğrulanmış takvim yok, bilinmeyen yılı normal saymak yasak.
- [6698](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.6698.pdf), [5510](https://www.mevzuat.gov.tr/MevzuatMetin/1.5.5510.pdf), yol taşımacılığı ve takograf özel düzenlemeleri, AETR kapsamı ile güncel içtihat bu koşuda tam doğrulanamadı. Sürüş ihlali veya dinlenme uygunluğu fiilî çalışma toplamından çıkarılmaz. Cihaz verisi incelenmeden otomatik uygunluk verilmez.

## 12.12.2026 tarihli resmî kaynak eki

Bu bölüm ilk incelemeyi tamamlar. Depodaki ilk incelemede babalık iznine ilişkin yürürlük bilgisi açıktaydı. TBMM kayıtlarıyla bu nokta doğrulandı. Aşağıdaki kanunlar TBMM kabul metinleridir. KAYSİS kopyaları da son değişiklikleri tam içermeyebilir. Bu inceleme tüm hükümlerin güncel, yürürlükte ve işletmeye uygulanabilir olduğunu onaylamaz.

|Kaynak ve madde|Kapsam|
|---|---|
|[TBMM • 7578 işlem bilgisi](https://www.tbmm.gov.tr/Yasama/Kanun/5F9CED52-3776-46E4-BE23-019CB8DA2666)|Kanun 22.04.2026 tarihinde kabul edilmiş ve 01.05.2026 tarih ve 33240 sayılı Resmî Gazete’de yayımlanmıştır.|
|[7578 m.15, 16 ve 27](https://cdn.tbmm.gov.tr/KKBSPublicFile/D28/Y4/KanunMetni/9bf93173-7648-4771-ab36-0e45666c423d.htm)|m.16, 4857 Ek m.2 birinci fıkradaki beş ibaresini on olarak değiştiriyor. Değişiklik m.27 uyarınca yayım günü yürürlüğe giriyor. Babalık izninde 01.05.2026 geçişi bu değişiklikle uyumlu. m.15 ile değişen analık ve koruyucu aile hallerine ayrıca bakılmalı.|
|[6698 m.4, 7, 10 ve 12](https://cdn.tbmm.gov.tr/KKBSPublicFile/D26/Y1/T1/KanunMetni/49b3460d-3d92-413d-9a12-555cfa749b1f.html)|Amaçla sınırlı tutma, veri sorumlusu bilgilendirmesi, güvenlik ve şartları ortadan kalkmış verinin imhası incelenmeli. İşletmenin saklama süresi ve imha prosedürü tamamlanmadan gerçek dosya aktarmayın.|
|[7499 m.33 ve 34](https://cdn.tbmm.gov.tr/KKBSPublicFile/D28/Y2/KanunMetni/48c107c3-a4dc-468e-bcf2-f7c8c24af1b0.htm)|6698 m.6 ve 9 değişiklikleri. İstihdam ve İSG alanında hukuki yükümlülük için zorunluluk, tüm sağlık dosyasını saklama yetkisi vermez. Merkezi kopyanın alıcısı, yeri ve varsa yurt dışı aktarım şartları ayrı doğrulanmalı.|
|[5510 m.86, TBMM kabul metni](https://cdn.tbmm.gov.tr/KKBSPublicFile/D22/Y4/T1/KanunMetni/aaa80129-8427-46c3-8373-893614e78ad6.html)|Prim ve işyeri kayıtları için tarihsel kaynak. Değişiklikler tekleştirilmedi. Buradan kesin SGK hesaplaması veya belge imha süresi çıkarılmadı.|
|[KKD Yönetmeliği • işyerinde kullanım m.5–9](https://kms.kaysis.gov.tr/Home/Goster/42418)|Toplu korumanın önceliği, işe ve kullanıcıya uygunluk, bilgilendirme ve kullanım şartları ayrıca doğrulanmalı. Teslim belgesi tek başına yeterli olmaz.|
|[Çalışanların İSG eğitimi m.5, 6, 15 ve Ek 2](https://kms.kaysis.gov.tr/Home/Goster/42267)|İncelenen kopyada katılım tutanağında yer, tarih, katılanlar, eğiticiler, imzalar, konu ve süre aranır. Dış kurum unvanı kaydedilmeli. Taslak çıktı temel eğitim belgesinin veya eğitici onayının yerini tutmaz. Yürürlükteki son yönetmelikle karşılaştırma gerekli.|
|[İş ekipmanları yönetmeliği m.5–8, 10–11](https://kms.kaysis.gov.tr/Home/Goster/42219)|Makine teslimi tek başına operatör yetkinliği, muayene, periyodik kontrol ve risk eğitimi yerine geçmez.|
|[Yapı işlerinde İSG yönetmeliği m.5–8 ve Ek 4](https://kms.kaysis.gov.tr/Home/Goster/42788)|Şantiye görev formu ile işveren koordinasyonu, sağlık ve güvenlik planı, yıkım ve kazı tedbirleri ayrıca denetlenmeli.|
|[Bankadan ödeme yönetmeliği m.10–11](https://kms.kaysis.gov.tr/Home/Goster/38741)|Erişilen kopya 2016 değişikliğini içeriyor. 2025 değişikliği için güncelliği kanıtlamıyor. Yaklaşık on çalışan söz konusu olduğundan kapsam ve istisnayı mali müşavirle teyit edin, banka kanalı ve dekontu esas alın. Yazılımda nakit seçeneği bulunması yasal izin sağlamaz.|

## Denetim izleri

İndirilen içeriklerin SHA-256 özetleri aşağıdadır.

- TBMM • 7578 işlem bilgisi · `f06d95ffe53680c0b4fa56831472b48407d30ccc8941e006fa2e945cfb7cfcc5`
- 7578 m.15, 16 ve 27 · `aabf5dc4bf56d57f906446f9529d6b7898388617ffec3cd95fb9beb74ea4e7d4`
- 6698 m.4, 7, 10 ve 12 · `aa88246d346bccc52c569d36ace43397329e80b0b3c8b9e0c84ed4566b699b4f`
- 7499 m.33 ve 34 · `ab3c9c33adc1f86c335f990327731caae9918e0ef2e241bd913d3645487dfa13`
- 5510 m.86, TBMM kabul metni · `f0fe977376ef334d8203afe2aed45b309a2d98e15ccdf6fa80e2281f9d8be9f1`
- KKD Yönetmeliği • işyerinde kullanım m.5–9 · `e828e69fad5d128e1c536adc4474732e1bf15baa1b3bcc248dc2d5641416e013`
- Çalışanların İSG eğitimi m.5, 6, 15 ve Ek 2 · `4b5f8f4fa355422c5a62997cc96465db40f6da53150c5fc806a1723048643266`
- İş ekipmanları yönetmeliği m.5–8, 10–11 · `8dd00fbf44446292681a027e54a949ca060678a93aea75143172c65a8b58911d`
- Yapı işlerinde İSG yönetmeliği m.5–8 ve Ek 4 · `1bb01d426bbabc670e8a2d0f01d72fa944c722993339293f5729c49b281287f7`
- Bankadan ödeme yönetmeliği m.10–11 · `90b2b19ed93dd5d5c3e95befe74fe1bdeef895062fc1a11e92a4e6090e95896b`

## 13 Aralık 2026 · Önceki kaynak notlarını güncelleyen doğrulama

| Resmî Gazete | Uygulama |
|---|---|
|[04.06.2025 · 32920 · m.4–5](https://www.resmigazete.gov.tr/eskiler/2025/06/20250604-9.htm)|1 Temmuz 2025'ten itibaren yönetmelik m.10 kapsamında Türkiye genelinde en az üç işçi. Puantaj ödemesi banka hesabı gerektirir. Kayıt sayısı tek başına hukuki kapsam tespiti sağlamaz. Banka dışı yasal istisna değerlendirmesi muhasebeye aittir.|
|[02.04.2026 · 33212 · m.7, 13–14, 17, 24, 26–28 ve geçici m.1](https://www.resmigazete.gov.tr/eskiler/2026/04/20260402-2.htm)|2013 eğitim yönetmeliği kaldırıldı. Fiilî işe başlamadan önce en az iki saatlik uygulamalı ve yüz yüze işe başlama eğitimi temel eğitim süresinden ayrılır. Eğitici, çalışan ve işveren veya vekili imzalar. Eski eğitim belgeleri geçiş kurallarına göre incelenir.|
|[Aynı yönetmeliğin Ek-2 formu, s.2](https://www.resmigazete.gov.tr/eskiler/2026/04/20260402-2-1.pdf)|Katılım tutanağı ile başarı sonrası temel eğitim belgesi ayrıdır. Üründeki eğitim formu konu, süre, yöntem, tehlike sınıfı ve eğitim verenler için iç takip taslağıdır. Ek-2 belgesinin yerine kullanılamaz.|
|[01.05.2026 · 7578 m.16 ve 27](https://www.resmigazete.gov.tr/eskiler/2026/05/20260501-1.htm)|4857 ek m.2 babalık izni 1 Mayıs 2026 itibarıyla 10 gün.|

2027 dinî tatil günleri [ODTÜ](https://oidb.metu.edu.tr/tr/odtu-ankara-ve-erdemli-kampusleri-2026-2027-akademik-takvim) ve [TOBB ETÜ](https://www.etu.edu.tr/tr/akademik-takvim) yayımlarından karşılaştırıldı. Diyanet bağlantısı HTTP 403 verdi. Akademik ara tatiller alınmadı. 2429 m.2 gereği 8 Mart ve 15 Mayıs arifeleri yarım, 9–11 Mart ve 16–19 Mayıs tam gündür. 19 Mayıs tek sayılır. Tarihsel hesaplarda kayıtlı gün dökümü korunur. 2028 henüz kapsama alınmadı.
