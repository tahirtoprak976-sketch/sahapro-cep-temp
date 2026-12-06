# Elle iş girişinde birimler — v3.10.59

İş türü nedeniyle gizlenen seçenekler açıldı. Manitou, vinç, nakliye ve diğer işlerde mevcut Sefer, Saat, Yevmiye, Ton, m³ ve Adet birimleri seçilebilir. Yeni ve henüz birimi seçilmemiş makine işinde Saat; nakliyede Sefer önerilir. Kullanıcı birimi seçtikten sonra iş türünü değiştirmek o seçimi sıfırlamaz. Taslak, tekrarlanan iş ve düzenlenen kaydın birimi açılışta korunur. Puantaj yalnız Saat biriminde, toplu nakliye satırları yalnız nakliye + Sefer seçiminde açılır.

Fiyat motoru değişmedi. Fiyat seçilen müşteri/araç/birim kapsamından gelir; örneğin Saat fiyatı Sefer işine taşınmaz. Uygun fiyat yoksa kayıt fiyatsız kalır; sıfır fiyat üretilmez. Hiçbir eski kayıt otomatik değiştirilmez. Şema ve kayıt biçimi aynı (8).

| Ölçüm | v3.10.58 | Aday |
|---|---:|---:|
| Manitou formunda seçilebilir birim | 2 | 6 |
| Vinç formunda seçilebilir birim | 1 | 6 |
| Birim seçimi değişen iş türünde korunur | Hayır | Evet |

Aynı yeni regresyon testi değişmemiş sürümde MANUAL_WORK_UNITS_RESTRICTED ile düşer; adayda geçer. Tarayıcı sınavı gerçek formdan Sefer/Ton/m³/Yevmiye/Adet kayıtlarını, farklı birim fiyatlarını ve bilinmeyen fiyatı; eski kaydın değişmezliğini, tekrar/taslak devamını ve 320–768px genişlikleri denetler. Gerçek telefon denenmedi. Tüm CI kapıları ve yayın doğrulaması tamamlanmadan yayında sayılmaz.

Yükseltme sınavlarında yalnız beklenen sürüm/önbellek adı yeni sürüme taşındı; veri, dosya ve taslakların birebir korunması beklentileri aynıdır. Son yayındaki v3.10.58 üzerinden ayrıca kurulu servis çalışanı yükseltmesi sınanır.

Önceki adayın251 Node/143 tarayıcı ve tüm yükseltme kapıları geçti. Yayın öncesinde başka bir görev v3.10.58 mazot karşılığı iş düzeltmesini yayımladığı için bu değişiklik son yayının üzerine taşındı. Mazot teslimatı olmayan onaylı işin yakıt hakkını koruyan o düzeltme ve testi korunur; birleşik v3.10.59 yeniden tam kapıdan geçirilir.
