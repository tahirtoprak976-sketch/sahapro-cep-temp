# Personel belge kataloğu

Her belge iç kullanım için imzasız taslaktır. İlk üretimde yeni numara verilir. Aynı önizlemenin tekrarı veya arşivden indirilen kopya aynı dosyadır. İşlemler ve kaynak belgeler birbirine dönüşmez. Başka kişi, iptal edilmiş izin, eksik kaynak ve uyuşmayan ödemede hazırlama durur. Belgedeki boşluklar imzadan önce doldurulacak alanlardır.

|Kod|Belge|Kâğıt|Kaynak ve insan incelemesi|
|---|---|---|---|
|annual|Yıllık izin talep ve onay|A4|Seçilen talep, plan, hak yılı ve kayıt anı bakiyesi. Gerçek kullanım ayrı belgelenir.|
|register|Yıllık izin kayıt belgesi|A4|Doğrulanmış açılış, hak yılı ve etkili izinler. Çalışılmayan günler, önceki hak, kıdem, yol ve fiilî dönüş elle teyit edilir. İşçi imzası için yalnız fiilî kayıt ve dönüş satırı ayrılır. Yönetmelik ekiyle satır satır karşılaştırılmalı.|
|excuse|Mazeret izni|A4, 110|Mazeret, olay ve işbaşı, olay kanıtı ayrıca kontrol edilir.|
|unpaid|Ücretsiz izin|A4|Talep ve tarih aralığı. Özgür irade ve hukuki neden aranır.|
|advance|Avans|A4, 110|Tek defter satırı ve tek bağlı hesap hareketi.|
|payment|Ödeme bilgisi|A4, 110|Tek ücret ödemesi, tarih, hesap yöntemi. Dekont yerine kullanılmaz.|
|slip|Ücret hesap pusulası|A4|Muhasebe referansı, ödeme günü ve aktarılan tüm bordro kalemleri, açık doğrulama. Tutar hesaplamaz.|
|account|Personel cari ekstresi|A4|Tüm dönemlerde defter satırları ve bakiye. Saha avansı ve iadeleri ayrıca inceleyin.|
|attendance|Aylık puantaj|A4|Fiilî saat, dinlenme, günlük durum, iş önerisi.|
|overtime|Fazla çalışma kaydı|A4|Ayla kesişen hafta toplamları, sözleşme süresi ve onay kontrolü.|
|consent|Fazla çalışma onayı|A4|Karar kutuları boş gelir, imza ve geri alma bildirimini insan inceler.|
|assignment|Geçici şantiye görevi|A4|Tek vardiya, şantiye, araç, süre ve koşullar.|
|vehicle|Araç teslim ve iade|A4|Araç zimmeti, sayaç, anahtar, hasar ve varsa iade.|
|machine|İş makinesi teslimi|A4|Aynı envanterdeki makine zimmeti. Araç sınıfı kullanıcı tarafından kontrol edilir.|
|equipment|Ekipman zimmeti|A4|KKD dışı ekipman, seri ve durum.|
|ppe|KKD teslimi|A4|Kişiye ait KKD teslimi. Yenileme, eğitim ve uygunluk ayrıca incelenir.|
|training|İSG eğitimi|A4|Eğitim belgesi, içerik, eğitici, yer, katılım ve yöntem.|
|defence|Savunma istemi|A4|Somut olay ve tebliğ bilgisi, süre, yer, vekil incelemesi.|
|incident|Olay ve hasar tutanağı|A4|Yer, saat, gözlem, tanıklar, ekler, önlemler. Resmî bildirimi başlatmaz.|
|contract|İş sözleşmesi taslağı|A4|Görev, süre, başlangıç, çalışma ve ücret koşulları. Hukuki inceleme gerekir.|
|service|Çalışma belgesi|A4|Görev ve hizmet tarihleri. Çıkış bilinmiyorsa doğrulama bekler.|
|folder|Özlük dosyası listesi|A4|Etkin belge envanteri, tarih ve geçerlilik. İçerik veya T.C. numarası yok.|

Şablon anahtarı ve kaynak listesi js/personnel-legal/centre.js dosyasındadır. Arayüz için centre-ui.js, çıktı için document-engine.js kullanılır. İzin kayıt belgesinin resmî ek ile birebir eşdeğerliği ve muhasebe pusulası ile sözleşmenin içerik yeterliliği doğrulanmadan resmî kullanıma çıkılamaz. Hukuki dayanaklar PERSONNEL_LEGAL_RULES.md içindedir.

### 13.12.2026 düzeltmesi

İzin ve puantaj ekranındaki PDF ve ıslak imza asıllarının indirilmesi de açık yönetici oturumu, etkin kilit ve tekrar doğrulama gerektirir. Yeni izin formunda kimlik numarası için boş çizgi vardır. Gerekiyorsa yetkili kişi elde doldurur. İmzalı arşiv asılları değiştirilmez. İSG eğitim kaydı iç takip amaçlıdır. Eğitim katılım tutanağı ve yetkili tarafından düzenlenen Ek-2 belgesi ayrıca arşivlenmelidir.
