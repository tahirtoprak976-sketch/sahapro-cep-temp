# SOLO · İZİBİZ · Aşama 3

25 Aralık 2026 · Sentetik test · 719d6f523f349f8aba196eda24fbe1b1fdf61efa tabanı

## Sonuçlar

Önceki beş denemeye yedi ayrı test satışı ve iki tam iade eklendi. Belgeler İZİBİZ test sisteminden XML ve PDF olarak alındı. Test hesabında e-Fatura göndericisi ve alıcısı aynı test VKN'sini kullandı. Tutarlar gerçek işletme kayıtlarına yazılmadı.

| İşlem | Belge no | Cari etkisi |
|---|---|---|
| e-Arşiv iptali | SAT2026475119702 | 201 İPTAL. 1.600 TL tevkifat düzeltmesi geri alındı. Hakediş 24.000 TL olarak kaldı. |
| Tam iade | SFT2026443278638 | SFT2026444771525 için 29.400 TL alacak sıfırlandı. |
| Tevkifatlı tam iade | SFT2026559829998 | SFT2026554543175 için 23.200 TL alacak sıfırlandı. |

İptal hakedişin silindiği anlamına gelmez. Test hareketleri ters kayıtla düzeltilir, önceki belgeler korunur. Kasa veya tahsilat üretilmez. Düzeltilmiş faturanın yeniden kesilmesi, kısmi iade ve müşteriye para gönderimi bu deneme kapsamında yoktur.

## Tevkifat

601–627 ve 801–825 için oranlar test profillerine tanımlandı. 52 kod × 2 kanal × satış ve tam iade ile 208 yerel XML ve XSLT kontrolü yapıldı. 601, 602, 603, 614, 625 ve 823 e-Fatura ve ayrıca 601 e-Arşiv test servisinde doğrulandı. Önceki aşamada 624 her iki kanalda doğrulandı. Yerel kontrol tam GİB şematron onayı değildir. Otomatik vergi sınıflandırması yapılmaz.

## Ortak merkez

center.py içindeki Center, cihaz başına farklı erişim anahtarıyla tek bir sunucudaki SQLite kayıtlarını kullanır. Anahtarlar ve TLS sertifikası çalıştıran ortamdan sağlanır. İstemci yalnız test profili seçer. Sunucu tutarı ve iş kimliklerini tekrar hesaplar. Merkez ulaşılamadığında cihaz kendi başına gönderime geçmez. Sunucudaki ilk rezervasyon, bağlantı kaybolsa bile korunur. Üretimde birden fazla bağımsız merkez kullanılmamalıdır.

İki ayrı istemci kimliği ve TLS üzerinden 32 eşzamanlı başvuru aynı test kaydı için tek gönderim oluşturdu. Servis yeniden başlatma, bağlantı kaybı, yanlış anahtar ve merkez çevrimdışıyken işlem testleri yerel sunucu ve taklit gönderim servisiyle yapıldı. Hazır örnekler gönderilmiş belge numaralarına sabitlendi. Tekrar çalıştırma yeni belge oluşturmaz. Merkez dış ağa açılmadı. Telefon uygulamasına canlı bağlantı tanımlanmadı.

## İptal ve iade sınırları

cancel.py yalnızca EA601 test belgesi için kullanılabilir. ETTN ve belge numarası ile talep yapıldı. İlk kuyruk yanıtı son onay olarak kullanılmadı. İZİBİZ durum sorgusunda 201 İPTAL doğrulandı. Gönderilmiş temel e-Fatura iptali için harici onay gerekir. Taslak iptali veya ticari ret bu işlem yerine kullanılmadı. Harici onay ve bekleme davranışı sentetik olaylarla sınandı. GİB'e giriş yapılmadı.

İade belgesinin referans numarası, tarihi, türü ve tutarı doğrulanır. İade ve iptal anahtarları kalıcı kayıtla korunur. İki tam iade senaryosu test hesabında doğrulandı. İade sürecini gerçek alıcılarla kullanma yetkisi verilmedi.

## Tekrar çalıştırma

Node 24, Python 3.12, OpenSSL, Playwright ve Chromium ile denendi. Test kanıt paketindeki solo-test-state dizinini bu README ile aynı dizine koyunca aşağıdaki kontroller çevrimdışı yapılabilir. TLS testi yalnız geri döngü adresinde geçici sunucu açar.

```sh
python -m pip install -r tools/izibiz/requirements.txt playwright
node --test tools/izibiz/test-*.mjs
python -m unittest discover -s tools/izibiz -p 'test_*.py'
python tools/izibiz/replay.py
python tools/izibiz/phase3.py
python tools/izibiz/test_ui.py
```

SOLO_CHROMIUM ile tarayıcı yolu verilebilir. Aşama 3 sonuçları test ekranında yerel #/fatura/izibiz-test yolunda gösterilir. phase3.py --refresh yalnız test servisini sorgular. Kullanılan belgeler sandbox hesabında sonradan değişirse sonuç yeniden incelenmelidir.

## Kaynaklar

- https://dev.izibiz.com.tr/soap/soap-ws2/earchivews/e-arsiv-fatura-i-ptal-cancelearchiveinvoice
- https://izibiz.com.tr/e-belge-onemli-baglantilar/
- https://kodveoran.com/tevkifat-kodlari/
- https://cdn.gib.gov.tr/api/gibportal-file/file/getFileResources?objectKey=arsiv%2Fyardim-kaynaklar%2Fyararli-bilgiler%2Fkdvde-kismi-tevkifat-uygulamasinda-tevkifat-oranlari.pdf
