# SOLO personel merkezi · v3.10.62 adayı

## Kullanım

Personel → Ayrıntılı personel kartı aç ile ad, sicil ve görevi girin. Mevcut kişiyi yeniden oluşturmayın. Kartta Genel bilgiler, İzinler, Puantaj, Maaş ve avans, Araç ve makine, İSG ve yeterlilik, Özlük dosyası ile Belgeler ve yazdırma bulunur. Eski dört kısayol ve ilişkili kayıt sekmeleri yerindedir.

1. İzinler → İzin talebi ve kararlar bölümünde çalışanın geçmişini belgeyle doğrulayın. Açılışta her hizmet yılı için o tarihte **kalan** gün ve kullanılan parçalar gerekir. Kullanılmış günleri ikinci kez düşmeyin. İzin hesabı bilinmiyorsa bekletin.
2. Maaş ve avans → Aylık hesap mevcut ücret türünü, dönem hesabını ve masraf iadelerini gösterir. Banka ödemesini Ücret ve avans defterinden tek kez kaydedin. Aynı ödemeyi ayrıca saha avansı, kasa veya banka hareketi olarak eklemeyin. Özlük dosyasında Banka dekontu seçip var olan ödemeye bağlayın.
3. Araç ve makine sekmesinde görev, zimmet ve iade bulunur. KKD tesliminde ürün ve tekil seri numarası girin. Yenilemede eski teslimi açıklama ve tarihle iade alın, yeniyi ayrı teslim edin. Birden çok gün için görevler vardiya bazında ayrı girilir.
4. Güvenlik ekranında yönetici kilidini açın. Özlük dosyasında sadece gereken evrakı seçin. Sağlıkta tanı ve tetkik yüklemeyin. Belge referansında T.C. numarası kullanmayın. İnceleme tarihini ve arşiv parolasını girin. Parola kaybolursa içerik kurtarılamaz.
5. Belgeler ve yazdırma → belge → kaynak → PDF hazırla. Kontrol edin, imzasız örneği gerekiyorsa şifreli arşive ekleyin. İmzalı izin ve puantaj asılları mevcut İzin ve Puantaj ekranından ayrı doğrulanır.

## Kayıt ve yetki sınırları

| Alan | Tek kaynak ve denetim |
|---|---|
| Kişi | personnel.id korunur. employee_number, exit_date, contract_week isteğe bağlı. Aynı sicil için eşzamanlı yazım IDB işleminde denetlenir. Doğrulanmış izin tarihleri kart düzenlemesiyle değiştirilmez. |
| İzin | izin_kayitlari.planDurumu taslak → onayli → donus veya iptal, taslak → ret, fiili → donus. Karar tarihi ve gerekçe ayrı tutulur. Revizyon ve işlem günlüğü aynı transaction içindedir. İmzalı belge ve kapanmış ay kilitleri önceliklidir. Ret ve iptal bakiyeye katılmaz. Dönüş işbaşı tarihinden önce onaylanamaz. |
| Puantaj | puantaj_kayitlari fiilî süre, shift_assignments plan, work_records faturalama, meter_readings makine sayacıdır. Plan ve izin çakışması iki yönde kontrol edilir. Puantaj kaydının fiilî süreleri ücret tahakkuku oluşturmaz. |
| Para | enterprise-db.savePayroll ve payrollBalance korunur. request_id tekrarı aynı kaydı döndürür. Farklı istekle aynı kişi, dönem, gün, tür ve tutardaki aktif ödeme ikinci kez reddedilir. Ayrı ama aynı tutarlı meşru taksitler de durabilir. Ayrı gün veya farklı tutarı aynı dış ödeme sayma güvencesi yoktur. İki farklı eski kayıt otomatik eşleştirilmez. |
| Teslim | solo-db.saveCustody, returnCustody ve vehicles.assignee_id aynı işlemde çalışır. Ekipman kaydında ppe işareti var. Dış belge bağlantısı mali işlem üretmez. |
| Arşiv | documents üzerinde personnel_vault, vault_attachment, vault_sha256, review_on, linked ve iptalde voids ile void_reason alanları eklenir. attachments içindeki personnel_encrypted dosyası AES-GCM ve PBKDF2 ile şifrelenir. İptal ek kayıt oluşturur. Değiştirme ve silme reddedilir. |
| Yedek | Şema 8 değişmez. Toplu veri geçişi yok. Tam yedek ve merkezi anlık kopya şifreli eki taşır. Geri yüklemede sahip, dosya tipi, ilişki ve SHA-256 kontrol edilir. Parçalı yedekte tüm parçaları saklayın. Geri yükleme sonrası açmayı ve dosyayı doğrulayın. |

## Sınırlar

sp_role tarayıcı seçimi, cihaz kilidi ve yeniden doğrulama kullanılır. Sunucu tabanlı rol yetkisi yoktur. Kilitli cihaz, ayrı kullanıcı profili ve şifreli tam yedek gerekir. Dosya gövdesi dışında mevcut personel alanları, ilişki, kategori, belge no, karar gerekçesi ve tarihleri yedek ve merkezi kopyada görülebilir. Eski ekler kendiliğinden şifrelenmez. İndirilen PDF cihazda açık kalır. Yönetici alıcıyı kontrol etmeli ve geçici indirmeleri kaldırmalıdır.

Saklama kontrolü uyarı amaçlıdır. Hukuki sebep, erişim listesi, süre, dava nedeniyle saklama ve imha talimatı işletme tarafından belirlenmeden otomatik imha yapılmaz. İptal yasal imha sayılmaz. Bu adayda doğrulanmış KVKK uyumu, güvenli elektronik imza, yargısal delil garantisi veya eski sürüme güvenli geri dönüş iddiası yoktur. Yeni durumları tanımayan eski yazılımla aynı veritabanına yazmayın.

## Eski sürümde okuma

Ret ve iptal kararları geçmişte gerekçeyle görünür. Yalnız doğrulanan karar yazıcısı bu kayıtları active=false işaretler. Eski v3.10.61 hesaplayıcısı böylece kullanılmış izin saymaz. Dönüş kaydı kullanımı korur. İlk açılış kilidi ret ve iptal geçmişiyle de sürer. Eski sürümün geri yükleme doğrulayıcısı yeni durumları ve diğer izin türünü tanımaz. Yeni yedeği eski yazılıma geri yüklemeyin. Birlikte yazma ve düşürme onaylanmadı.

Merkezi kopya, JSON nesne anahtarlarını sıralar. Özel belge bağlantısı da anahtarların sırasından bağımsız, içerik ve kapsam aynı kalacak biçimde doğrulanır.

## 13.12.2026 · Kabul denetimi sonrası

- Saha formundaki avans seçimi geçici bir taslakla ücret defterini açar. Tutar ve not URL'ye yazılmaz. İkinci onaydan önce mali kayıt yoktur. Asistan ve eski kayıtlar için saha olayları okunmaya devam eder.
- IndexedDB iki kaynağı birlikte kilitler. Aynı kişi, gün ve kuruş tutarında avans tekrarı iki giriş sırasında da reddedilir. Gerçek iki ayrı aynı tutarlı ödeme olasılığı manuel mutabakat gerektirir. Eski kayıtlar otomatik birleştirilmez.
- İş kaydı tek başına yevmiyeyi kesinleştirmez. Atanmış araçtan gelen isimsiz işte günlük taban sıfır olarak bekler. Kişi adı bulunan işten gelen tutar önizlemedir. Takvimdeki önerileri doğrulamadan kapanış ve paylaşım yapılamaz.
- Puantajda dönem kapanışı için banka hesabı seçilmeden 0 ile yalnız tahakkuk oluşturulabilir. Gerçek ödemeyi kaydetmek için hesap, tutar ve ayrıca onay gerekir. Tutar yalnız ücret bakiyesiyle sınırlıdır. Tahakkuk, ödeme ve banka hareketi aynı işlemde yazılır. Ekran açıkken hesap değişirse işlem reddedilir. İade ayrı listede gerçekleşmiş ödemeyi doğrular, ek gider yazmaz.
- Geri yüklemede özlük ekinin kişi ve kaynak bağlantısı, banka hareketinin kaynağı, yönü, tutarı ve tarihi doğrulanır. Telefonun iki geri yükleme ekranı, şifreli eklerin kapsamını ayrıca yönetici ve arşiv parolasıyla denetler. Parçalı yedeklerde kontrol ilgili ek geldiğinde yapılır. Arşiv parolası saklanmaz. Anahtar kaybı durumunda şifreli ek açılamaz.
- Şema 8 korunur. Yeni izin durumlarını tanımayan v3.10.61 üzerine yeni yedek yazılmamalıdır. Önceki sürümün ret, iptal ve dönüş kararlarını otomatik çevirmesi güvenli değildir. Geri dönüşte yeni doğrulayıcıları ve özel arşiv desteğini koruyarak önceki personel görünümüne dönülür. Üretimden ayrı ortamda tools/personnel_rollback165.py ile yeni bir dizinde prova yapılır. Eski yedekle güncel kayıtların üzerine yazılmaz.
- Merkezi kopyadaki dosya içeriği şifreli olsa da personel adı, ödeme, izin gerekçesi ve belge numarası yetkili SQL erişiminde okunabilir. Kopya için ayrı yetki ve saklama politikası gerekir. Bu güncelleme merkezi bağlantı açmaz.
