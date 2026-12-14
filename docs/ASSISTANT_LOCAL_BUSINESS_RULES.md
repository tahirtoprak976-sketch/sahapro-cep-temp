# Yerel okuyucuda işletme kuralları

Kural numaraları kullanıcının “SAHAPRO SOLO Yerel Okuma Kuralları” belgesine aittir. Yerel okuyucu kaynak metinden taslak üretir. Katalogdaki gerçek adlar ve ilişkiler uygulamada tanımlanır. TEST kodları ve örnek bedeller katalog kaydı olarak yüklenmez.

## Bu değişiklikte uygulananlar

| Kural | Davranış ve sınır |
| --- | --- |
| K02, K32 | Aynı araç ve miktarı bildiren farklı personelin işleri ayrı kalır. Kayıtlı iş karşılaştırması her iki personel biliniyorsa farklı personeli mükerrer saymaz. Kimlik veya fiş ayrımı korunur. |
| K10–K13 | Göreli iş günü ilgili mesajın başlık tarihinden çözülür. Başlık yoksa gün doğrulanana kadar kart seçili gelmez. Başlık yılı çıkarımsa göreli tarih de çıkarım olarak gösterilir. Gece saati otomatik gün kaydırmaz. |
| K14 | Bilinen gönderenin açık sefer dağılımında iki varış ayrı kart olur. Toplamla dağılım çelişirse iki varış korunur ve miktar teyidi gerekir. Açık toplamdan sonra ayrıca belirtilen sefer ayrı kalır. |
| K23 | Kaynağı yazılmayan mazot veya tek başına “şantiyeden” ifadesi depo çıkışını kanıtlamaz. Açık depo ifadesi, kayıtlı depo kanıtı veya kullanıcı tarafından önceden tanımlanmış işletme ayarı kullanılabilir. Kaynak belirsizse kaynak seçilmeden yakıt kaydı yapılamaz. |

Sentetik tekrar kontrolleri `tests/assistant-independent161.test.mjs` dosyasında. Mevcut 20 mesaj ve 38 kartlık veri kümesi aynı kalır.

## Mevcut destek ve sınırları

| Kurallar | Mevcut kapsam |
| --- | --- |
| K01, K34, K35 | Kartta alan düzeltmesi ve açık kayıt onayı ayrı işlemlerdir. Bağımsız kısa sohbet satırları toplu listede elenir. “İşlendi say” ayrıca onaylanır. Sonradan gelen düzeltmenin hedefi kullanıcı tarafından belirlenir. |
| K03–K09, K20 | Bilinen gönderen, araç plakası, tekil katalog takma adı, mevcut müşteri ve şantiye ilişkileri kullanılır. Tanınan çalışma bağlamları ayrılabilir. Başkası adına bildirim, süresiz araç teyidi ve anonim katalog ilişkileri ayrıca tanımlanmalıdır. |
| K15, K16, K18, K19, K21, K31 | Ölçü türleri mevcut okuyucuda ayrılır. Süre ve saha bağlamı için doğrulama kullanılır. Açık katalog kapsamı dışında malzeme ve fiyat dönüşümü yapılmaz. “Adet” veya dahil yükleme bedeli için açık iş teyidi gerekir. |
| K17, K24, K25, K29 | Sözleşme ve fiyat denetimleri, geçerli depo ve müşteri yakıtı kuralları ve hak ile fiilî teslimat ayrımı uygulamanın mevcut iş ve finans akışlarında bulunur. Sayısal işletme tarifesi bu değişiklikle eklenmez. |
| K11, K22, K26–K28, K30, K33 | Ayrı mesajların otomatik bağlanması, yakıt ya da fiş devrinin mutabakatı, gider ve tahsilat, bedelsizliğin kapsamı ve eski merkezi kopyadan eksik kayıt kararı ayrı kabul gerektirir. İş ve araç yakıtı yerel okuyucusu bu senaryolar için yetki vermez. |

Kullanıcının açık kararlar listesi genel varsayıma dönüştürülmez. Katalog ilişkisi isteyen örnekler sentetik katalogla sınanır.
