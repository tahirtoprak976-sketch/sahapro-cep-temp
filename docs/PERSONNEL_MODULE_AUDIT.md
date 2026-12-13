# SOLO personel başlangıç denetimi · 12 Aralık 2026

Taban gh-pages c94e541c69402b453f942c103852cbc38d8bfa32, v3.10.61, IndexedDB 8. 14 açık PR kontrol edildi. gh-pages hedefli #330 (merkezi eşitleme), #331 (WhatsApp), #240 ve #234 (asistan) ayrı kaldı. Diğerleri farklı tabanlı asistan zinciri. Yeni dal feat/personnel-centre165. ANA projesi kullanılmaz.

|Alan|Karar|Kaynak ve gerekçe|
|---|---|---|
|Personel kartı|GELİŞTİR|m-ops liste, pro.master oluşturma/düzenleme, personnel-workspace üst dosya, personnel.id tek kişi. employment_date ve iseGirisTarihi farklı olabiliyor.|
|Depolar|KORU|core.ENTITY_STORES, db.readSnapshot ve personnel-legal/migration şema 8. Yeni tablo gerekmez.|
|Maaş ve avans|ÇAKIŞMA RİSKİ|payroll-core saha avansı ile defteri birlikte okur. enterprise-db.savePayroll tek işlem içinde ödeme ve tek banka ya da kasa bacağı üretir. İkinci ödeme yazıcısı eklenmez.|
|Cari|KORU|enterprise-core.payrollBalance defter bakiyesidir. payrollFor dönem simülasyonu ile aynı kabul edilmez.|
|Puantaj|GELİŞTİR|personnel-legal/api, guard ve workflow imzalı dönem, ara dinlenmesi ve örtüşme denetler. payroll-core.dayGrid işten gelen öneri içerir. Makine ve fatura süreleri fiilî saat değildir.|
|İzin|GELİŞTİR|leaveLedger doğrulanmış açılış, parça kuralı ve hafta tatili içerir. Ret, iptal ve dönüş ayrımı eksik. 2026 dışı takvim sınırlı.|
|Kasa ve banka|KORU|payroll_entries.request_id, cash_record_id, bank_movement_id tek zincir. Kesinti guard ile engellenir.|
|Filo, görev ve iş|ÇAKIŞMA RİSKİ|solo-db.saveCustody/returnCustody ve vehicles.assignee_id, shift_assignments ile work_records.plan_assignment_id kullanılır. shiftFields yalnız eski izin olaylarını kontrol ediyordu.|
|İSG, KKD|EKSİK|documents sahipliği ve custody_records kullanılabilir. Rol bazlı eksik belge listesi ve KKD dökümü gerekli.|
|PDF ve dijital fiş|GELİŞTİR|document-engine yerel DejaVu, personnel-legal/document ve digital-slip ayrı imza kapsamları. Eski fiş imzası yeni belgeye geçirilemez.|
|Yedek ve geri yükleme|KORU|backup.fullBackup/restoreBackup, backup-crypt ve personnel-legal/restore. İmzalı evrak için özet ve sahip kontrolü var.|
|Merkezi kopya|ÇAKIŞMA RİSKİ|central-mirror-core tüm kayıt ve ekleri taşır. Özel arşiv içeriği aktarılmadan önce şifrelenmeli. sp_role yerel seçimdir, tek başına güvenli kimlik doğrulama değildir.|
|Bordro ve donanım|EKSİK|Kesin vergi/SGK hesabı ve doğrulanmış yazıcı SDK'sı yok. Yalnız muhasebe girdisi ve PDF teslimi.|
|Test ve yayın|KORU|258 Node dosyası, 145 tarayıcı paketi, eski sürüm geçişleri, finans ve salt okunur kopya iş akışları. Yayın gh-pages ile yapılır. Bu dal yayımlanmaz.|

Uygulama sırası önce izin geçişleri ve görev kilidi, sonra kayıtların salt okunur görünümü ve belge merkezi, son olarak tarayıcı, PDF, yedek ve regresyon doğrulamasıdır.
