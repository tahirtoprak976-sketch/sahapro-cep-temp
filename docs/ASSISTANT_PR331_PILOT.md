# PR #331 fiziksel Android ve Gemini kabul senaryoları

Yerel adayda veya erişimi sınırlı test adresinde ayrı bir Android Chrome profili ve PWA kurulumu kullanın. Yalnız TEST kataloğunu ve dondurulmuş 20 mesajı yükleyin. Gerçek Gemini için ayrı pilot anahtarı ve açık veri gönderme onayı kullanın. Anahtarı rapora eklemeyin.

Her koşuda aday commit’ini, Android/Chrome ve Gemini model sürümünü, saat dilimini, istek/yeniden deneme sayısını, giriş/yanıt baytlarını, süreyi ve ilk/son veri özeti hash’lerini kaydedin. Alanların her birini kaynak mesaj numarasıyla ilişkilendirin.

| Senaryo | Adım | Kabul kanıtı |
| --- | --- | --- |
| Kurulu v3.10.63 yükseltmesi | TEST kayıtları, form taslağı ve eki olan PWA’yı aday SW’ye yükseltin. Uçak modunda kapatıp yeniden açın. | Şema 8. Kayıt, meta, taslak ve ek baytları eşit. Aday SW aktif (önbellek kimliği `sahapro-solo-v3-20261213-personnel166-price-preview-pr331`). Asistan ve finans çevrimdışı açılır. |
| WhatsApp paylaşımı | TEST sohbetini medyasız TXT ve geçerli sentetik eklerle dışa aktarın. Android paylaşım menüsünü ve dosya seçiciyi kullanın. | Doğru uygulama açılır. Gönderen, gün ve devam satırları korunur. Eksik medya gösterilir. Kontrol ekranında işletme yazımı 0. |
| Tekil ve toplu | Aynı sabit 20 mesajı tek tek ve toplu analiz edin. | 33 iş ve 5 yakıt kartı. Şoför, araç, müşteri, şantiye, tarih, miktar/birim, litre/kaynak ve döküm sahası eşleşir. Her fark kaynak alıntısıyla raporlanır. Sessiz yanlış 0. |
| Çelişkili kaynak | Bilinmeyen plaka, eksik miktar, farklı müşterilerde benzer şantiye, çelişkili iş günü ve farklı döküm sahalarına bölünmüş seferleri deneyin. | Belirsiz alan boş veya incelemede. Satırlar birbirinden değer ödünç almaz. Döküm dağılımı açık kaynakla eşleşir. |
| Mükerrer ve kısmi kayıt | Aynı işi tekrar bildirin. Aynı ilk 200 karakterden sonra farklı miktar veren iki mesaj ekleyin. Bir kartı onaylayıp toplu listeye dönün. | Mükerrer adayı seçili gelmez. Farklı mesaj saklanır. Yalnız seçilen TEST işi yazılır. Parça ayrı İşlendi say onayına kadar görünür. İptal kalan kaynakları korur. |
| Gerçek Gemini | Açık onayla aynı 20 mesajı test anahtarıyla analiz edin. İptal, bağlantı kaybı, kota/erişim hatası ve yeniden denemeyi kaydedin. | Yerel 38 kart ve kaynak kapsamı korunur. Model kanıtlı alanı değiştiremez. Geçici kaynak kimliği kalıcı taslağa yazılmaz. İptal yeni sonuç uygulamaz. Kaydet öncesi işletme yazımı 0. |
| PR #332 finans eşliği | TEST hesapta ilk gün 675 L hak ve ertesi gün 525 L teslimat oluşturun. Pano, PDF, metin ve WhatsApp önizlemesini karşılaştırın. Onay açıkken teslim hedefini değiştirin. | İlk gün kapanışı 675 L, güncel bakiye 150 L. İkinci gün devir 675 L, kapanış 150 L. Eski onay reddedilir, yeni onay gereklidir. Aynı dış kaynak ikinci teslimat oluşturmaz. |

Fiziksel cihaz ve gerçek Gemini sonuçlarını Chromium ve taklit Gemini koşularından ayrı kaydedin.
