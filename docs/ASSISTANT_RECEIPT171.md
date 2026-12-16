# Asistan dekontu ve alıcı banka hesabı — v3.10.69 taslak

Temel: yayımlanmış SOLO v3.10.68, f77aeaad3fa4cf3f6981db2226aa90b78b151ab0. Şema8 değişmedi. Gerçek işletme kayıtlarına yazılmadı. Bu geliştirme yayımlanmadı.

## Sorun ve davranış

Asistanın tahsilat kartı banka kataloğunu yalnız ilk çizimde gösteriyor; boş katalogda hesap ekleme yolu sunmuyordu. Diğer belge türlerinden farklı olarak tahsilatın özgün dosyası kayıtla bağlanmıyordu. Tahsilat önerisinde fotoğraf sırası da bulunmadığından dekont tarihi mevcut fotoğraf/tarih doğrulamasına ulaşmıyordu.

- Görsel/PDF okumasının mevcut izinli Gemini yolu korunur; koleksiyon önerisi `photo` ile ilgili belgeye bağlanır. Gerçek model çağrısı bu çalışmada yapılmadı.
- Özgün dosya tahsilat kartında önizlenir ve dosya seçimi gösterilir. Tek dosyalı tek tahsilat taslağında ek varsayılan seçilidir; alan doğruluğu ve mali onay bundan türetilmez.
- Dosya ve düzenlenen alanlar telefondaki IndexedDB taslağında saklanır. Yeniden açmak yeni model çağrısı veya kayıt onayı oluşturmaz. Onay kutusu her açılışta boş kalır.
- Kayıtlı alıcı banka hesapları yenilenebilir; hesap yoksa taslak kapatılmadan hesap eklenebilir. Açılış bakiyesi boş başlar ve açık kullanıcı girişi gerekir; dekont tutarı açılış bakiyesi yapılmaz.
- Okunan açık **alıcı IBAN** etiketi, geçerli TR kontrol basamakları ve tek aktif kayıtlı hesap birlikte varsa hesap önerilir. Gönderen IBAN veya birden fazla hesap eşleşmesi seçim üretmez. Model metni belgenin gerçekliğini kanıtlamaz; kullanıcı mali onayı zorunludur.
- Başarısız/iptal/bekleyen dekont tahsilat olarak engellenir. Mevcut tarih çelişkisi kapıları korunur.
- Havale tahsilatı, banka hareketi, cari tahsilat ve özgün ek tek IndexedDB işlemiyle yazılır. Ekte hata olursa tümü geri alınır.
- Aynı dosya özeti farklı mesaj veya dosya adıyla ikinci para hareketi oluşturmaz. Alanlar farklıysa çakışma verir. Aynı gün/tutarda farklı gerçek ödemeler için önceki mükerrer incelemesi korunur.
- Kullanıcı benzer kaydın aynı ödeme olduğunu açıkça seçerse ve tek, birebir uyumlu banka tahsilatı varsa dekont mevcut kayda eklenebilir; ikinci tahsilat oluşmaz. İptal cevabı ek veya para yazmaz.
- Kayıt sonucu Tahsilat / dekont bağlantısı verir. Kasa/tahsilat ayrıntısında özgün görsel/PDF bulunur. Kaydedilmiş ek tam yedekte özgün baytlarıyla korunur.

## Sınırlar

Bu sürüm banka dekontlu müşteri **Havale/EFT tahsilatı** içindir. Nakit karta banka dekontu bağlanması kayıtta engellenir. Banka, müşteri, tarih ve ödeme onayı uydurulmaz. İstemci OCR/model okuması her bankanın dekont doğruluğunu garanti etmez. Gerçek Gemini ve fiziksel Android üzerinde sınanmadı; sentetik, taklit model yanıtı kullanıldı.

Bekleyen dekont taslağı bu telefonda çevrimdışı saklanır; mevcut yedek biçimi genel taslak dosyalarını dışa aktarmamaktadır. Kaydedilmiş tahsilat eki ise tam yedeğe dahildir. Yeni bulut eşitleme veya uzak kayıt yetkisi eklenmedi.

## Doğrulama

- `tests/collection-receipt171.test.mjs`: kaynak sırası, TR IBAN, yalnız alıcı hesabı, eşit/çoklu hesap belirsizliği, tutar kanıtı, iptal/bekleyen ödeme, tarih çelişkisi, açık mali onay, özgün bayt ve aynı dosya çakışması.
- `tools/e2e/collection_receipt171.py`: gerçek uygulama ekranı + tek taklit model yanıtı; boş banka kataloğuna yerinde hesap ekleme; onay öncesi sıfır tahsilat; model çağrısız taslak geri açma; özgün dosya; gerçek IDB ek yazma hatasını enjekte edip tüm mali hareketlerin geri alındığını doğrulama; yeniden gönderim/yarış; mevcut tahsilata yalnız ek bağlama; kayıt ayrıntısı ve tam yedek.
- Mevcut tarayıcı regresyonları: `assistant_files81.py`, `assistant_finance99.py`, `finance_integrity.py`, `invoiced_work170.py`, `work_billing168.py` başarılı.
- Gerçek servis çalışanı yükseltmesi: v3.10.68 → v3.10.69; kayıtlar, hakedişler, meta, taslaklar ve özgün ek baytları aynı; yeni modüller önbellekte doğru; çevrimdışı açılış başarılı (`upgrade_billing168.py` güncel temel ile).
- Mevcut assertion veya finansal eşik gevşetilmedi. Sürüm/önbellek beklenenleri yeni adaya güncellendi. Yayın manifesti yalnız değişen yetkili dosyaların yeni özetlerini içerir.

266 Node test dosyası yerelde başarılı (67,04 saniye); yeni kaynak korumasının testleri ayrıca tekrar başarılı. GitHub CI sonuçları teslimde ayrıca belirtilir. Bu belge başarılı yerel denemeleri gerçek telefon/model başarısı olarak sunmaz.
