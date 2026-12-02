# Ana sayfa ve Finans: kapsamı açık, kayıt değiştirmeyen özetler

Ana sayfada günlük özet ve üç temel işlem (iş ekle, mesaj yapıştır, fiş yükle) öne alınır. Bugün/son 7 gün/bu ay seçimi, birimleri ayrı gösterir. Tek öncelik listesinde ilk üç kontrol görünür, diğerleri açılır. Operasyon, filo ve grafiklerin kendi ekranlarına bağlantılar korunur. Ana sayfanın veri kapsamına taşeron kartları eklendi; kayıtlı taşeron borcu ödeme takibiyle aynı taraf doğrulamasından geçer. Eksi stok için yakıtın kaç gün yeteceği söylenmez; giriş ve fiziksel stok kontrolü istenir.

Finans dönem özeti günlük işlem düğmelerinin hemen altındadır. Müşteri alacağı tüm tarihler olarak ayrı kalır. Satıcı/taşeron alış belgelerinin kalan borcu ve yakın vadeli kısım, maaş/vergi/kredi gibi kapsam dışı borçlar belirtilerek gösterilir. Kasa/banka beyanının tarihi ve güncelliği açıkça yazılır; bu beyan tahsilat toplamından türetilmez.

Eksik fiyat, tutarı olmayan yakıt/gider, kira maliyeti bağlanmamış taşeron işi ve personelin tahakkuk bekleyen dönemleri sonuç hesabını durdurur. Beklenen maaş veya kira tutarı kendiliğinden borca/gidere yazılmaz. Alış belgesi, tedarikçi ödemesi, stok alımı, yakıt tüketimi ve müşteri tarafından verilen yakıtın mevcut kayıt kuralları değiştirilmez.

Dönem sonuç modeli açık KDV bilgisiyle net/KDV/brüt ara toplamlar oluşturur. KDV temeli eksikse net sonuç gösterilmez. Fiyatlı iş tutarı ile kayıtlı maliyet farkı ayrıca `recordedDifference` olarak korunur; bu değer net kâr olarak sunulmaz. Tüm kalemleri doğrulanmış olsa bile gösterilen kayıtlı faaliyet farkı; kaydı olmayan giderler, finansman, vergi veya amortismanı bildiğini iddia etmez. Götürü sözleşmelerin dönemsel tamamlanma yüzdesi varsayılmaz.

Masrafın içindeki döküm tahmini, tahmin hariç kayıtlı maliyetten ayrı gösterilir. Tutarı hesaplanamayan kısım sıfır sayılmaz. İş, fiyat eksiği, tahsilat ve maliyet ayrıntılarına geçişte dönem başlangıç/bitişi korunur. Kaynak kayıtlar, cari bakiyeler, fiyat snapshotları, onaylı işler ve görseller değiştirilmez; veritabanı şeması 8 olarak kalır.

Doğrulama: sentetik hesap ve kapsam testleri; 390 px mobilde dönem/işlem bağlantıları ve kayıtlara yazılmadığı kontrolü; v3.10.55 kurulu servis çalışanından v3.10.56 güncellemesi; kayıt/meta/taslak ve dosya baytlarının aynen korunması; yeni modüllerin çevrimdışı açılışı. Üretim müşteri verileri testlere eklenmemiştir.
