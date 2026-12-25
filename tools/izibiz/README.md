# SOLO • İZİBİZ test entegrasyonu

25 Aralık 2026 • SOLO v3.10.82 adayı 181e25343004ab30ff3e30b00df6be94a46342e6

Yalnız izole test kopyasında çalıştırın. Yerel görünüm Faturalanacaklar → İZİBİZ test belgeleri. Doğrudan yol `#/fatura/izibiz-test`. Telefon ve canlı veritabanı kullanılmaz. XML ve PDF dosyaları sadece yerel araçla alınır. Test ekranı gönderim yapmaz. Hesap parolası sadece terminalde sorulur. Sunucu adresleri test ortamına sabittir.

## Doğrulama

Node 24, Python 3.11+, Chromium ve Playwright kullanıldı. Depo kökünden çalıştırın.

```sh
python -m pip install -r tools/izibiz/requirements.txt playwright
node --test tools/izibiz/test-claim.mjs
python -m unittest discover -s tools/izibiz -p test_soap.py
python tools/izibiz/run.py --send
python tools/izibiz/run.py
python tools/izibiz/test_ui.py
```

İlk --send yalnız eksik test senaryolarını oluşturur. İkinci çağrı yalnız sorgular. Sonuçlar gecikebilir. Durum beklemedeyse gönderim yapmadan sorguyu tekrarlayın. Aynı dizindeki solo-test-state kaydını silmeyin. Başka klasördeki kurulum aynı kilidi paylaşmaz. Zaman aşımı veya ret halinde otomatik tekrar yoktur. Test sonrası çalışma klasörünü yayınlamayın. Tarayıcı testi için gerekirse SOLO_CHROMIUM ortam değişkeni kullanılır.

## Sonuçlar

| Senaryo | Net | KDV | Toplam | Son kontrol |
|---|---:|---:|---:|---|
| EF · 2 sefer + 1,5 saat | 24.500 | 4.900 | 29.400 | SEND - SUCCEED |
| EA · 2 sefer + 1,5 saat | 24.500 | 4.900 | 29.400 | 120 RAPORLANACAK |
| EF3 · 3 sefer + 1,5 saat | 34.500 | 6.900 | 41.400 | SEND - SUCCEED |

Tutarlar TL. Üç bağımsız sentetik hakedişin her birinde XML satırları, KDV, toplam, ETTN ve PDF metni kontrol edildi. İlk EF belgesinin test uyarısında Türkçe karakter bozuldu. EA ve EF3 için sade karakterli şablon doğrulandı. EA PDF indirmede ReadFromArchive boş ZIP verdiği için UUID ile GetEArchiveInvoiceList kullanıldı. EA rapor gönderimi yapılmadı. Elektronik posta ve SMS gönderimi kapalı.

21 hakediş testi, 12 Python testi ve 360/1280 piksel Chromium bileşen testleri geçti. Uygulamanın tamamı, fiziksel telefon, servis çalışanı, üretim imzalama ve resmi raporlama kapsam dışı. Deneme dalı yayın adayı olarak kullanılmamalı. Gerçek müşteri girişi, tevkifat, özel KDV ve cari güncelleme kapalı. ETTN kilidi yerel klasörle sınırlı. Üretim için kalıcı sunucu kaydı ve erişim yetkileri ayrıca gerekir.

Kaynaklar • https://dev.izibiz.com.tr/category/efatura-earsiv ve https://dev.izibiz.com.tr/category/kimlik-dogrulama-mukellef
