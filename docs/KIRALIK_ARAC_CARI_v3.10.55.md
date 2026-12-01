# Kiralık araç ve araç sahibi hesabı

Dışarıdan kiralanan araç filoda `Taşeron` mülkiyetiyle tutulur ve mevcut `contractors` kartına bağlanır. Ekranda adı “Kiralık / Taşeron” ve “Araç sahibi / kiralayan”dır. Araç sahibini seçmeden kiralık kart kaydedilmez.

- Filo → Araç ekle veya Kartı düzenle: mülkiyet ve araç sahibi seçilir.
- İş kaydı müşteriye bağlı kalır; araç sahibinin kimliği iş anında `contractor_id` olarak saklanır. Araç sahibini sonradan değiştirmek eski işleri ve borçları taşımaz.
- Taşeron kartında toplam borç, ödenen ve kalan borç gösterilir. Tutarı girilmemiş işler ayrı listelenir; sıfır maliyet varsayılmaz.
- “Kira maliyetini gir”, mevcut alış belgesi formunu gerçek araç sahibi, iş, müşteri, araç, tarih ve Taşeron maliyet türüyle açar. Kullanıcı tutarı ve KDV bilgisini kontrol edip kaydeder. Borç `payables`, ödeme `supplier_payments` üzerinde çalışır; ikinci gider türü yoktur.
- İş detayındaki maliyet ekleme de araç sahibini önceden seçer. Başka taşeronun işine kira borcu bağlanamaz.
- Asistan, açıkça kiralık olduğu söylenen yeni araç için Taşeron araç kartı önerir. Kart önizlemesinde mülkiyet ve araç sahibi seçilir; kart onaylandıktan sonra iş yeniden eşleştirilir. Yeni sahibi otomatik tahmin etmez ve borcu fiyat olmadan oluşturmaz.
- Geçmiş onaylı iş aktarımı da mevcut araç sahibini işte saklar. Önceki iş kayıtlarına geriye dönük sahiplik yazılmaz.

Doğrulama: rental-core, maliyet/assistant/history regresyonları ve 390 px mobil tarayıcı testi. Mobil test mevcut veritabanı işlemleriyle 12.000 borç, 3.000 ödeme, 9.000 kalan ve yeniden denemede tek borç doğrular. Tüm test verileri sentetiktir.

Yeni tablo veya veri şeması sürümü yoktur. Gerçek işletme kaydı oluşturulmadı. Canlıya alınmadan önce inceleme için hazırlanmıştır.
