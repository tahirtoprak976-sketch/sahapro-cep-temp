# SOLO · Yedek Sağlığı ve Çakışma Merkezi

Temel sürüm 3.10.74, şema 8, gh-pages aceed692e33386ad4f45c8c3d2ef02079d6cfd56. Önceki RC1 yaması gerekmez. Bu değişiklik eşitleme veya geri yükleme davranışına müdahale etmez.

Ayarlar ekranındaki merkez tam geri yükleme kartından ayrıdır. Biçim taraması, mevcut kayıtların JSON dönüşümünü bellekte sınar. Tek parça şifreli tam yedekle karşılaştırma aynı cihaz kimliğini gerektirir ve SOLO mergePreview sonucunu kullanır. Tablo sırası 1’den başlar. Ortak kayıtlardaki farklar ile tek taraflı kayıtlar ayrı sayılır. Üst düzey JSON alanları listelenir. Yalnız izin verilen tür ve alanların değerleri gösterilir. Gizlenen değerlerde alan adını kontrol edin. JSON dönüşümünde tür kaybı olabilir. Otomatik kabul ya da düzeltme yapılmaz. İşaretler kalıcı değildir.

Ekler kimlik, boyut, içerik ve üst veri üzerinden karşılaştırılır. Henüz arşivlenmemiş PDF taslakları ayrıca sayılır. Tam geri yükleme provası veya merkez doğrulaması yapılmaz. Geçmiş cihaz görüntüsü yoksa bugünkü durum tarihsel sonucu kesinleştirmez.

İzole doğrulama için Node 24 ile node tests/backup-health.test.mjs çalıştırılır. Testler örnek kayıtlarla sınırlıdır. Yayın öncesi gerçek Android dosya seçimi, kilit, bellek, yetkilendirme, çevrimdışı açılış ve tam uygulama regresyonu ayrıca sınanmalıdır.
