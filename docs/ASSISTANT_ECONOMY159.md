# Asistan: ilk ölçüm ve veri azaltma paketi — v3.10.57

**Yayın koşulu: tam CI ve canlı dosya/servis çalışanı doğrulaması. Güncel yayın durumu PR #327’de izlenir.** Önceki engeller ve düzeltmeleri: [yayın kapısı bulguları](ASSISTANT_ECONOMY159_BLOCKERS.md).

Bu paket model zekâsında veya 15/38 hazır kart oranında artış iddia etmez. Önce ölçüm, istek maliyeti ve veri paylaşımını düzeltir. Ajanın tur sınırı ve seçili model politikası korunur; ölçüm olmadan sınır kısılmaz. Gerçek Google kotası için sabit 20/500 gibi sayılar kullanılmaz.

## Telefonda görünenler

Gönder tamamlandığında son komutun gerçek API isteği, başarısız istek, araç turu, ek inceleme ve fiş tekrar okuma sayısı görünür. Yerel komut 0 istek gösterir. Günlük sayaç bu telefondaki kullanımdır; Google'ın kalan proje kotası değildir. Tanılama yalnız geçici bellektedir; mesaj, anahtar, URL ve kayıt kimliği tutulmaz. Günlük eski bütçe kapısı aynı şekilde çalışır.

PDF/fotoğraf/ses yoluna tüm rehber ve tüm cari toplamları eklenmez. Mesajda eşleşen kayıtlar ve açık ilişkiler gönderilir. İlgisiz son çalışılan müşteriler eklenmez. Bilinmeyen bağlam tahminle tamamlanmaz. Yalnız fotoğraf içeren satırda araç kimliği yoksa, o fotoğrafın OCR metnindeki tam plaka telefondaki tek kayıtla eşleşebilir. Birden çok plaka/kayıt adayında seçim yapılmaz; dolu veya elle seçilmiş araç değişmez.

Gönderilen metindeki kayıtlı adlar, plakalar ve kayıtlı iletişim/adres değerleri ile tanınan TR IBAN, e-posta ve Türkiye cep telefonu kalıpları istek içinde geçici belirteçlere çevrilir. Dönen plan telefonda eski değerlere çevrilir; para/tarih/alıntı doğrulaması bundan sonra çalışır. Eş adlı kayıtlar birleştirilmez. Harita cihaz belleğinde kalır, kayıt/ölçüm dosyasına yazılmaz.

**Bu tam anonimleştirme değildir.** Kayıtsız kişi adları ve serbest metindeki bütün kişisel bilgiler garantiyle bulunamaz. Fotoğraf, ses ve PDF içeriği maskelenmez; ek seçildiğinde bu uyarı görünür. Google'ın döndürdüğü imzalı model parçaları sonraki araç turuna değiştirilmeden aktarılır; yerel araç sonuçlarının metni ayrıca maskelenir. Sistem talimatının işletme adı ve kişi örnekleri genelleştirildi. Sadece ana asistanın ortak istek kapsamı bu pakette değişti; uygulamanın diğer bağımsız yapay zekâ sayfalarına tam gizlilik garantisi verilmez.

## Ölçüm

| Deterministik hat | v3.10.56 | Aday |
|---|---:|---:|
| Takma adlı 20 gerçek mesaj, tekil hazır doğru | 25/38 | 25/38 |
| Aynı mesajlar toplu hazır doğru | 15/38 | 15/38 |
| Toplu gereksiz soru | 14 | 14 (artışa karşı yeni tavan) |
| Tekil / toplu yanlış alan (işaretsiz dahil) | 3 / 3 | 3 / 3 |
| Sessiz yanlış / para tahmini / zorunlu işaret ihlali | 0 / 0 / 0 | 0 / 0 / 0 |
| Sentetik 63 örnekte hazır doğru | 24/63 | 24/63 |

Sentetik setteki 11 kaçırılan soru ve işaretsiz kartlardaki bilinen alan hataları bu paketle çözülmüş sayılmaz. Kategori ayrıntıları mevcut `measure` çıktısında korunur. `tests/gold` yerel ayrıştırıcı sınavı ayrı raporlanır.

Yeni 40 günlük komut cetveli: 20 yerel komut (iki hesap cevabı, belirsiz müşteri ve kayda ek seçimi dahil) + mevcut bağımsız sentetik güvenlik oraklarından seçilmiş 20 plan. Ofis komutları bu aşamada doğru ekrana geçişi ölçer; hakediş/teklif oluşturma başarısı gibi raporlanmaz. Yerel 20 komut: 0 model isteği. Plan tekrar oynatması gerçek API isteği ölçmez.

Yeni tarayıcı sınavı gerçek uygulama/SW/IndexedDB ve taklit Google HTTP yanıtıyla agent1 / yerel0 / PDF1 istek, isim geri çevirme, işaretsiz tahsilat, ham PDF uyarısı, ilgisiz rehber yokluğu ve sıfır işletme kaydı yazımını doğrular. Sayılar gerçek Gemini gecikmesi veya doğruluğu değildir.

## Komutlar

```
node tests/assistant-daily-gold159.test.mjs
node tests/assistant-economy159.test.mjs
node tests/assistant-real-messages.test.mjs
node tests/assistant-gold/run.mjs --report /tmp/assistant-gold.json
```

Canlı komut varsayılan kapalıdır, CI'de yasaktır; anahtar yalnız `GEMINI_API_KEY` ortamından alınır. Çıktı ve sayaç yalnız `/tmp` altında tutulur. Bütçe/izin ve örnek başına tek taşıma denemesi korunur. Eksik koşuda dondurulmuş cevap kullanılmaz. Bu koşucu üretim ajanı değil tek istekle plan çıkarımı kıyaslamasıdır; gerçek üretim ajanının maliyeti arayüz sayacıyla ayrıca gözlenir.

```
node tests/assistant-gold/daily/live.mjs --live --consent --free-tier-confirmed --synthetic-only --model LISTED_MODEL --budget 20 --usage-file /tmp/assistant-daily-usage.json --output /tmp/assistant-daily-live.json
```

Bu geliştirmede gerçek Gemini çalıştırılmadı; anahtar istenmedi. Gerçek Android, WhatsApp ve kamera akışı denenmedi.

## Tam tarayıcı kapısının ortaya çıkardığı mevcut bağlantı sorunu

Değişmemiş v3.10.56 ana sayfası `op_date/op_tab/op_vehicle/op_personnel` ile gelen eski operasyon ve kapanış bağlantılarını karşılamıyordu. `daily_review126` bu yüzden kırıldı; aynı hata eski sürümde de gösterildi. Açık operasyon sorgusu varsa mevcut işlem masası açılır; varsayılan ana sayfa kompakt kalır. Gün/dönem ve araç/personel filtreleri korunur. Sadece ekranı açmak kayıt veya kapanış oluşturmaz. Var olan günlük kontrol, işlem masası ve yeni ana sayfa testleri değiştirilmeden geçer.
