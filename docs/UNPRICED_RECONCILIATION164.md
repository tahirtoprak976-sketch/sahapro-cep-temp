# v3.10.61 — Fiyatsız mutabakat dosya ve müşteri güvenliği

Taban gh-pages b8a49a2 (v3.10.60); yeni dal fix/unpriced-reconciliation164. Gerçek işletme veya telefon verisi kullanılmaz. Şema8 ve mevcut kayıt biçimleri değişmez. Normal hakediş fiyat/KDV/snapshot ve kesinleştirme akışı korunur.

## İnceleme

Bildirilen ekranda Aralık işleri seçiliyken açılan PDF'nin oluşturma ve dönem tarihi Kasım ayını gösteriyordu. Eski bir indirme açılması olasıdır; gerçek Android PDF görüntüleyicisinin önbelleği burada incelenmediği için tek kesin neden diye sunulmaz.

Kodda yeniden üretilen iki açık:

1. Bütün müşterilerin ve tekrar indirmelerin adı SAHAPRO_Mutabakat.pdf. İki farklı müşteri için aynı dosya kimliği verilir. Mobil indirme listesinde doğru belgeyi ayırt etmek mümkün değildir.
2. Fiyatsız PDF üreticisi başlık müşterisi ile iş satırlarının müşteri/şantiye/dönem uyumunu denetlemiyor. Stale seçim/autofill veya programmatik filtre değişiminde farklı müşteri başlığı ile eski işlerin PDF'si oluşturulabiliyor. PDF hazırlığı sırasında seçim ve kaynak değişimi de yeniden doğrulanmıyor.

## Düzeltme

- Dosya adında müşteri, şantiye, başlangıç/bitiş ve her ihraca özgü harfli kimlik var. Dosya adları güvenli karakter/UTF8 uzunluk sınırından geçirilir; aynı müşteri/dönem için tekrar bile ayrı ad alır.
- Müşteri ve şantiye ayrı etiketlenir; şantiye seçimi boşken seçili işlerin tek ve doğrulanmış şantiyesi varsa adı gösterilir. Birden fazla şantiye tek yere atanmaz; satırlar ayrı kalır. Müşteri kaydı şantiye adına çevrilmez.
- Müşteri/şantiye adı ve ilişki ihraca ait güncel tek kayıt görüntüsünden alınır. Başka müşterinin satırı, şantiye veya tarih kapsamı, silinmiş/değişmiş iş, yinelenen kaynak ve belirsiz miktar/birim reddedilir.
- Hazırlık başlangıcında ve PDF font/işleme beklemeleri bittikten sonra kaynak, seçim, ekran ve filtreler tekrar denetlenir. Eski ekranın PDF'si yeni seçimde indirilemez. İki tık tek ihracat başlatır.
- Fiyatsız çalışma fiyat/KDV bilinmese de yapılabilir. PDF yalnız iş/tarih/şantiye/araç/miktar/birim taşır. İş sayısı görünür; ayrı araçların satırları birleştirilmez. Girilmiş kesirli miktar zorla iki haneye yuvarlanmaz. İç not, teknik kayıt kimliği veya fiyatlar müşteriye verilmez.
- Kayıtlı hakediş ekranında da güncel kayıtla gösterilen snapshot uyumu denetlenir; geçmiş snapshot ve fiyatlar değiştirilmez. Kaynak araç kimliği yeni hakediş kayıtlarına eklenmez; yalnız geçici mutabakat projeksiyonunda kullanılır.
- PDF üretmek; hakediş numarası, taslak, KDV, cari veya ödeme kaydı oluşturmaz. İndirme sonrası ekranda gerçek müşteri, iş sayısı ve dosya adı gösterilir. Dosya adının mobilde yatay taşması engellenir.

## Kanıt

Aynı filename ve yanlış müşteri başlığı regresyon testleri değişmemiş v3.10.60'ta FAIL, adayda PASS olmalıdır. Mevcut testler korunur; yalnız sürüm/önbellek hedefleri v3.10.61'e ilerletilir.

Sentetik gerçek Chromium/IndexedDB testi iki farklı müşteri ve tarih aralığında gerçek PDF indirip içeriğini okur. Kaydedilmiş hakedişten fiyatları saklayan PDF, hassas miktar/araçlar, fiyatı bilinmeyen işler, olay göndermeden değiştirilmiş müşteri seçimi, kaynak iş revizyonu ve font beklerken değişen seçim denenir. Her PDF öncesi/sonrası tüm kayıt/meta/taslak/ek görüntüsü aynıdır. 320/360/390/768 genişlikleri kontrol edilir.

Gerçek Android'de yanlış eski dosyanın açılması doğrudan yeniden üretilmedi; bu sınır korunur. Beklenen telefon kontrolü: yeni dosya adında seçilen müşteri/şantiye/dönem görülmeli, PDF başlığında aynı müşteri bulunmalı ve seçilen iş sayısı tutmalıdır.
