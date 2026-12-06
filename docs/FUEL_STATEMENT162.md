# Müşteri litre ekstresi ve nakliyesiz teslimat — v3.10.60 taslağı

Üretime yayın yetkisi YOK. Taban gh-pages ff9b588c9b3aa3d6c88cacaf407a69e174e617c0, v3.10.59. PR329 /083d06c ve sonraki PR328 birim düzeltmesi korunur. Şema8 aynı; eski işletme kaydı düzeltilmez. Yalnız TEST veriyle çalışılır.

## Kök neden / önce ve sonra

Eski fuelStatementText satırları from/to ile süzüyor, dip toplamı filtresiz customerFuelLedger ile hesaplıyordu. 1 Aralıkta9 sefer×75=675L hak,2 Aralık525L teslimattan sonra ilk gün tekrar yazdırılınca satır +675L iken dipte Kalan150L çıkıyordu.

| Dönem | Devir | Hak | Teslimat | Kapanış | Güncel |
|---|---:|---:|---:|---:|---:|
| 1 Aralık |0|675|0|675|150|
| 2 Aralık |675|0|525|150|150|

Ortak saf customerFuelStatement geçmiş işin customer_fuel_allowance_l snapshotını okur; güncel75/90L anlaşmasıyla geçmişi yeniden hesaplamaz. Açılış/from öncesi, dönem/from-to dahil, güncel/today dahil ayrıdır. Boş başlangıç tüm geçmişi kapsar. Tarih hatası exception; veri miktarı/tarih/kaynak tutarsızlığı quality_issues ve etkilenen tutarlarda null olur. Bilinmeyen sıfır gösterilmez. Mililitre hassasiyetinde tamsayı hesap, negatif bakiye korunur. Aynı kayıt kimliği bir kez sayılır; çelişkili kopya incelemeye düşer. Gün içi iş önce, sonra teslimat ve sabit kayıt kimliğiyle deterministik sıralanır.

Müşteri panosu/PDF/metin/WhatsApp aynı dönem motoru ve özet etiketlerini kullanır; yürüyen bakiye ayrı gösterilir. Alt müşteri kapsamı önceki gibi doğrudan çocuklar olarak korunur. Normal TL hakediş PDF'i değişmez. customerFuelLedger eski imza ve sonucu korunmuş geriye uyumlu API'dir; tarihli raporlar artık bu filtresiz özeti kullanmaz.

## Nakliyesiz teslimat

Mevcut araç yakıt formunda Müşteri Verdi ve depo GİRİŞ formunda müşteriden teslimat var. Bu yollar hayalî iş gerektirmez. Kayıt öncesi litre etkisi ve fazla teslimat açık onayla gösterilir. Kimliği kesin onaylı dış aktarım için ayrı SAHAPRO_FUEL_DELIVERY_V1 paketi eklenir; eski mazot karşılığı nakliye paketinin boş iş koruması kaldırılmaz.

Paket geldiğinde yalnız meta taslağı ve bunun audit izi yazılır. İş/yakıt/tank/cari yazılmaz. Kart daima işaretsizdir; kullanıcı ayrıca işaretleyip Kaydet seçer, fazla alımda ikinci kutu gerekir. Tek transaction içinde güncel oturum/izin, kaynak, önizleme imzası ve negatif bakiye onayı tekrar denetlenir. Yalnız gerçek araç yakıtı veya depo girişi oluşur; yeni iş, kasa, TL mahsup, fiyat veya KDV yoktur.

Kaynak başına bir kalıcı source_key ve değişmez toplam; bunun altında araç/depo dağılımı vardır. UUID veya dağılım değişse de eski kaynak tekrar kullanılamaz. Eski barter_evidence ve meta bağlantılarından kaynaklar okunur; silinmiş/tombstone kaynak tekrar yaratılmaz. Karma pakette bir tekrarlı satır varsa paket tümden reddedilir. Kimliksiz eski manuel teslimatta aynı gün/litre benzerliği kesin eşitlik sayılmaz: aktarım insan incelemesi ister, otomatik birleştirme/silme yoktur. Kaynak kimliği olmayan iki dış olayın kesin aynı olduğunu sistem tek başına kanıtlayamaz; bu sınır raporda açık tutulur.

Bağlantılı depo/araç kayıtları ayrı düzenlenemez; restore bağlantı ve dış kaynak tekrarlarını denetler. Mevcut work signature, rule drift, OP_CONFLICT, tahsilat kutuları ve DRAFT-ONLY parser değiştirilmez.

## Doğrulama

Yeni testler: fuel-statement-regression162 (değişmemiş sürümde kapanış hatasını üretir), customer-fuel-statement162 (675/525/150, negatif/gelecek/tarih/hassasiyet, parçalı kaynak tekrarları, depo/araç, restore ve normal TL PDF yalıtımı), fuel_statement162 tarayıcı (gerçekIDB, işaretsiz kart, PDF baytlarından metin doğrulama, yarışta1 kayıt1 ret ve açık fazla-alım onayı).

fuel-barter154.test.mjs ve fuel-barter-work-only160.test.mjs aynen korunur. Tüm testlerin nihai sonucu PR'da ayrıca yazılır. Gerçek telefon, gerçek müşteri verisi, gerçek Gemini/WhatsApp kullanılmadı. READY_FOR_RELEASE tüm kabul/CI sonuçları tamamlanmadan verilmez. Üretime yayın yapılmaz.
