# v3.10.57 — önceki yayın kapısı bulguları

2 Aralık kontrolünde canlıya alınmadı ve PR taslak bırakıldı. Kullanıcının Bölüm6 durma kuralı uyarınca, tarayıcı kapısı CI'de ve düzeltme sonrası kalan senaryoların yerel kontrolünde geçmediği için çalışma durduruldu. İkinci tam CI koşusu başarıyla tamamlanmış gibi raporlanmaz.

## Tam CI'de yakalanan ilk engel

Kaynak34178e3, [koşu46981166156](https://github.com/tahirtoprak976-sketch/sahapro-cep-temp/actions/runs/46981166156): `daily_review126.py:21`, kapanışı incele bağlantısından sonra `[data-op-pane=close]` yok. Aynı hata değişmemiş v3.10.56'da yeniden üretildi. Bu sürümün kompakt ana sayfası eski `op_*` bağlantılarını artık karşılamıyordu.

03c9669 düzeltmesi, yalnız açık operasyon sorgusunda mevcut işlem masasını açar. Varsayılan kompakt ana sayfa korunur. Eski günlük kontrol, işlem masası ve yeni ana sayfa testleri değiştirilmeden geçti. İşletme kaydı yazılmadığı kontrol edildi. `prove_home_operation159.py` değişmemiş sürümdeki sorunu yeniden üretir.

## Düzeltme sonrası kalan tarayıcı senaryolarının kontrolü

CI'nin ilk hatada durduğu noktadan sonraki senaryolar ayrıca çalıştırıldı. 35 senaryo tamamlandı;32 geçti,3 geçmedi. Sonra durma kuralı nedeniyle kalan koşu durduruldu. Bunlar ikinci başarılı tam CI sonucu değildir.

| Test | Kanıtlanan engel |
|---|---|
| `system_review108.py:59` | Varsayılan ana sayfada `[data-home-profit]` yok. Test, doğrulanmamış hakediş kaynağında sayısal kâr gösterilmeyip kontrol uyarısı gösterilmesini bu alandan denetliyor. |
| `executive_decisions107.py:12` | Varsayılan ana sayfada `[data-operation-desk]` bekleniyor; yeni ana sayfa burada işlem masasını göstermiyor. `home_finance158` ise varsayılan ana sayfada işlem masası bulunmamasını denetliyor. Eski ve yeni ekran sözleşmelerinin birlikte ele alınması gerekiyor. |
| `finance_workspace106.py:23` | Telefonda görünür kontrol sayısı30; mevcut üst sınır26. Beklenti artırılmadı. |

Bu üç senaryonun değişmemiş v3.10.56'daki durumu ayrıca yeniden ölçülmedi; tamamının önceki sürümden geldiği iddia edilmez. İlk kapanış bağlantısı hatasının önceki sürümde varlığı ayrıca kanıtlandı.

## Geçenler ve sınırlar

-34178e3 üzerinde250 Node dosyası, iki yan CI işi ve `assistant_turn`10/10 geçti.
- Asistan ajanı, taslak düzenleme, sohbet,100 işlik liste,25 iş + yakıt + fotoğraflar, mobil çalışma alanı ve yeni gizlilik/sayaç senaryosu yerelde geçti.
- Kurulu v3.10.56→57 yükseltmesi şema8, kayıtlar, taslaklar ve eklerin birebir korunmasıyla geçti; bu kontrol kapanış bağlantısı düzeltmesinden önceydi.
- Dondurulmuş ölçüm: tekil25/38, toplu15/38; toplu14 gereksiz soru; sessiz yanlış/para tahmini/zorunlu işaret ihlali0/0/0. Bunlar canlı Gemini sonuçları değildir.
- Gerçek Gemini, gerçek Android, WhatsApp ve kamera denenmedi.
- Tam tarayıcı/yükseltme kapıları geçmedi. Merge ve Pages yayını yapılmadı. Eski kayıtlar düzeltilmedi, şema değişmedi, test beklentileri gevşetilmedi.


## 3 Aralık: yeni yayın yetkisiyle yapılan düzeltmeler

Kullanıcı yayına devam etme yetkisi verdi. Hakediş kaynağı doğrulanmadığında ana sayfada sayısal kâr yerine uyarı yeniden görünür. Personel ve teslim bildirimi toplamı, alt kırılımlarıyla ve bilinmeyeni sıfır saymadan gösterilir. Finans ayrıntıları açılır panellerde toplandı; 360px sınavında25 görünür kontrol ve2475px yükseklik elde edildi.26 kontrol/2500px eşikleri aynen korundu.

Eski `executive_decisions107` testi, finansal doğruluğa ek olarak artık ana sayfada yer almayan işlem masasını hazır olma seçicisi olarak bekliyordu. Test güncel karar özetini bekler; ayrıca işlem masasını açık `op_tab=close` rotasında denetler. Banka20000/personelde0/borç300/yaşlı alacak10000/stres-200 beklentileri ve kayıt değişmezliği korunur. Ana sayfanın ilk bölümü, yayındaki sade tasarıma uygun günlük işlemler alanıdır; asistanın ilk ekranda erişilebilirliği aynı740px eşiğinde denetlenir. Üç öncelikli iş kontrolü güncel öncelik grubuna taşındı.

Finans testindeki tarihsiz `#/gider` seçicisi, güncel tarih taşıyan gider bağlantısına yöneltildi. Her finans metriğinin dönem başlangıcını ve bitişini koruduğu ayrıca doğrulanır. Para doğruluğu, onay,26 kontrol,2500px,29 araç, yatay taşma ve hiçbir kaydı değiştirmeme beklentisi silinmedi veya gevşetilmedi.

Geçici test kopyalarında ve ardından adayda bu akışlar doğrulanır. Tam CI ve yayın doğrulaması tamamlanana kadar birleştirme yapılmaz. Yukarıdaki durma kaydı önceki kontrolün tarihçesidir; yeni sonuçların yerine geçmez.

Tarihî banka kanıtı aynı testi önce `--baseline-proof`, sonra normal modda eski sürüme karşı çalıştırır. Hazır olma seçicisi eski işlem masası veya güncel karar özetini kabul eder; bu sayede ikinci çağrı da gerçek banka dışlama beklentisine ulaşır. Eski sürümde banka20000 tutarının personelde görünmesi aynı finansal assertion ile reddedilir; adayda0 beklenir. Her iki eski-sürüm çağrısı ve aday aynı script ile ayrıca doğrulandı.

3 Aralık yerel tam tarayıcı ön kontrolü, sade ana sayfada kaybolan yerel ödeme öncelikleri, kesinleşmiş/kalan tahmini döküm maliyetleri ve filo belge sayacını da ortaya çıkardı. Bunlar mevcut salt okunur bileşenlerle geri getirildi. Döküm hareketi olan dönemde maliyet ayrıntıları açık görünür; bilinmeyen tutar sıfır gösterilmez. Diğer dönemlerde ayrıntılar kapalıdır. Eski testlerin yalnız ekran hazır olma ve tarihsiz finans bağlantısı seçicileri güncellendi; cari/KDV/tahsilat, fiyat uygulama/geri alma, kaynak değişmezliği ve tüm sayısal beklentiler korunur. Performans sınavı işlem masasını açık op_tab rotasında ölçmeye devam eder.
