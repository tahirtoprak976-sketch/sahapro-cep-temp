# Hakediş PDF ayrıntıları — aday v3.10.66

Üretim referansı: `e2ff0ae31d785aed7ae917667a398ef767c7e9ba` / v3.10.64. Ayrı dal: `feat/hakedis-pdf-details169`. PR337'nin müşteri bedeli geliştirmesine dokunulmaz. Yayın/merge veya gerçek kayıt yazımı yoktur.

## Davranış

Mevcut yatay sayfa, firma başlığı, renkler, nakliye/makine fiyat tabloları, KDV özeti ve imza alanları korunur. Üstte sefer, saat, yevmiye ve diğer kayıtlı birimler ayrı özetlenir. Yeni ayrıntı tablosu her kaynak kalemi ayrı gösterir: tarih, araç, miktar, fiş numaraları, güzergâh, tonaj, kısa müşteri açıklaması ve kontrol notu. Eski finansal gruplama ve saklı net/KDV/genel toplamlar değiştirilmez.

Tonaj: kapsamı belli toplam veya sefer başı değer, mevcut `resolveWorkTonnage` sözleşmesiyle okunur. Tek sefer/toplam kapsamı belirsiz ağırlık doğrulanmış toplama katılmaz. Açık tahmin işareti (`tonnage_estimated`, `tonnage_status=estimated` veya kayıttaki tahmin kaynak etiketi) ayrı gösterilir. Yeni tahmin üretilmez, makine tonajı yük tonajı sayılmaz, saat ile yevmiye dönüştürülmez. Olmayan tonaj sıfır olarak gösterilmez.

Ek müşteri bedeli işareti bulunan kalemler fiziksel miktar/tonajı artırmaz. PR337 henüz yayımlanmadığı için eski ayrı ücret kayıtları kendiliğinden dönüştürülmez. Aynı iş kimliğinin tekrarlandığı eski belgelerde miktar bir kez sayılır ve inceleme uyarısı verilir; eski parasal toplam onarılmaz/değiştirilmez.

Birim fiyatı eksik eski kalem sıfır fiyat gibi sunulmaz. Saklı parasal özeti değiştirmeden inceleme uyarısı gösterilir. Eksik/geçersiz başlık toplamı yeniden hesaplanmaz veya sıfıra çevrilmez. Mevcut kayıt ve kesinleştirme kapıları aynen geçerlidir; bu çalışma fiyatsız kalemden yeni hakediş oluşturma yetkisi vermez.

Fiyatsız mutabakat aynı miktar/fiş/tonaj ayrıntılarını sunar; fiyat/KDV/tutarları dışarı çıkarmaz ve parasal toplam üretmez. Mutabakat oluşturulurken fiyat dışı ek bilgiler değişirse mevcut ikinci okuma kontrolü dosya indirilmesini durdurur.

## Kaynak bütünlüğü ve mahremiyet

`hakedis-pdf-details.js` saf sunum katmanıdır. IndexedDB yazımı, şema değişimi, kayıt migrasyonu veya API çağrısı içermez. Mevcut hakediş snapshot'ı/tutarı salt okunur; yeni veri saklanmaz.

Hakediş kalemine güncel iş bilgisi yalnız aynı iş kimliği, müşteri, tarih, araç, şantiye, birim, miktar ve varsa iş türü/malzeme eşleşirse eklenir. Eşleşmeyen/silinmiş/çoklu kaynakta başka işten bilgi taşınmaz. Belge üstündeki miktarlar hakediş kaleminden okunur. Güncel ek bilgi kullanıldığında bunun sonradan okunduğu, tarihî hakedişin dondurulmuş bilgisi olmadığı PDF'de belirtilir. Yeniden çıktı alınması mevcut PDF dosyalarını değiştirmez.

Kısa açıklama yalnız `customer_note` veya iş türü/malzeme alanlarından gelir. `description` çok müşterili WhatsApp paketi içerebildiği için ham açıklama, `raw_message`, `internal_note`, maliyet, yakıt hakkı, gizli sözleşme fiyatları müşteri belgesine alınmaz. Güzergâh kullanıcının istediği açık ocak/varış alanlarından gelir; buradan döküm ücreti aktarılmaz. İşe bağlı kantar belge numarası ve doğrulanmış dijital fiş etiketi gösterilebilir; başka müşteriye/tarihe bağlı belge kabul edilmez. Yeni imzalı belge veya imza üretimi yapılmaz.

## Doğrulama

- 7 yeni bağımsız Node durumu: ayrı birimler/tonaj kapsamı, tahmin, eksik fiyat/toplam, açık sıfır, mevcut toplamların aynılığı, KDV dahil/vinç, yanlış müşteri/kaynak ve gizli veri sızmaması, mutabakat değişiklik kontrolü.
- Tüm `tests/*.test.mjs` dosyaları ayrı ayrı çalıştırılır; assertion/finansal eşik değiştirilmez. Sürüm pini yalnız aday v3.10.66'ya taşınır; release manifest gerçek dosya hash'lerini izler, dondurulmuş QA ağacı korunur.
- `tools/e2e/hakedis_pdf169.py`: uygulamanın gerçek Fiyatlı PDF/Fiyatsız Mutabakat düğmeleri, gerçek PDF indirme ve metin çıkarımı; DB/audit/draft/ek snapshot'ı değişmez; 35 uzun kalemin sonuncusu ve saklı toplam çok sayfalı çıktıda bulunur; 320/390/768px.
- `tools/e2e/upgrade_pdf169.py`: v3.10.64 → aday v3.10.66 gerçek service worker geçişi, şema8, eski fiziksel işler/ayrı ücret/ kesinleşmiş hakediş/taslak/ek baytları aynıdır; çevrimdışı hakediş ekranı ve önbellekte yeni modül doğrulanır.
- Mevcut 8 ilgili tarayıcı testi: hakediş hazırlığı, `hakedis_price_probe --require-fixed`, fiyatsız mutabakat, manuel birimler, müşteri snapshot'ı, finans bütünlüğü, fiyat uygulama ve iş dosyası.
- Bütün bağımsız tarayıcı dosyaları tekrar çalıştırılmaz; ilgili8 + yeni2 senaryo çalıştırılır. Fiziksel Android veya gerçek Gemini testi yapılmaz. Örnek PDF'lerde TEST/ÖRNEK müşteriler vardır; işletme verileri fixture/log/PR'ye taşınmaz.

Sonuç envanteri: `HAKEDIS_PDF_DETAILS169_TESTS.json`. GitHub CI yerel doğrulamadan ayrı izlenir. Taslak PR açılması canlı yayın anlamına gelmez.

Yerel son sonuç: **262 Node dosyası / 0 hata**, 7 yeni kontrol; mevcut8 + yeni2 tarayıcı senaryosu başarılı. Finansal snapshot ve gerçek IndexedDB salt-okunurluk denetimleri geçti. GitHub CI henüz ayrı değerlendirilmelidir.

Fiyatsız mutabakat ek kontrolü: ayrı MUTABAKAT belge profili ve üstte tek miktar özeti kullanılır; hakedişin net/KDV/genel toplam açıklamaları bu dosyada yer almaz. Ortak salt-okunur fiş/güzergâh/tonaj/açıklama ayrıntıları korunur. Ek regresyonla yeni durum sayısı8 oldu. Service worker aday önbellek anahtarı169b yapıldı.

Fiyatsız takip doğrulaması: tüm262 Node dosyası, gerçek fiyatlı/fiyatsız indirme testi, mevcut fiyatsız mutabakat tarayıcı testi ve169b yükseltmesi başarılıdır.

Yayın hazırlığı: kullanıcı hem fiyatlı hakediş hem fiyatsız mutabakat için açık yayın onayı verdi. Önceki CI hatası PDF doğrulamalarından sonraki örnek dosya kopyasında Cloud'a özgü `/workspace/shared/downloads` yolunun CI'da bulunmamasından kaynaklandı. Çıktı yolu artık taşınabilir; doğrulama assertion'ları korunur. Fiyatsız kapanış cümlesi imzalarla birlikte tutulur; salt imza için boş sayfa oluşması engellenir. Önbellek169c. Yayın ancak güncel CI başarılı olduktan sonra yapılır.

CI yayın kontrolü: taşınabilir örnek yolu düzeltmesinden sonra gerçek PDF ve hakediş hazırlık testleri CI üzerinde geçti. Sonraki eski mutabakat testi için eksik `pypdf` bağımlılığı, mevcut ana CI ile aynı6.10.0 sürümünde eklendi. Tüm seçili senaryoların üçüncü taraf importları envantere alındı; assertion veya test kapsamı kaldırılmadı.
