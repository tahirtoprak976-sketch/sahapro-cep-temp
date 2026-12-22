# Personelin ödediği yemek gideri aktarımı

Durum: PR #350 için kullanıcı yayın onayı verdi; yayın öncesi CI kontrolü.
Canlı gider kaydı henüz yapılmadı.
Temel: `05925f80375b255437c4cc1d5e2416e47cf78a0d` (SOLO 3.10.73).
Aday: SOLO 3.10.74, şema 8. Ana SAHAPRO ve merkezi eşitleme değişmez.

## Davranış

`SAHAPRO_EMPLOYEE_EXPENSE_APPROVED_V1` yalnız **Yemek** kategorisinde,
personelin gerçekten ödediği ve şirketin henüz geri ödemediği gideri alır.
Eski `SAHAPRO_PERSONAL_EXPENSE_REVIEW_V1/V2` malzeme/ocak protokolleri ve
telefondaki gerçek ödeme doğrulama kapıları aynen korunur. Yeni yol eski
protokolü ocaksız veya sahte iş bağlantısıyla kullanmaz.

Örnek: TEST personeli kendi cebinden 1.234,50 TL yemek öder. Açık sohbet
onayından ve ayrı telefon izninden sonra tek `expense_records` kaydı oluşur:
`Yemek`, `Personel Ödedi`, `reimbursement_status: Bekliyor`, gerçek tutar.
KDV belirtilmediği için `kdv_rate`, `kdv_amount`, `net_amount` null kalır;
KDV eklenmez veya sıfır varsayılmaz. Kayıtlı müşteri/şantiye yalnız maliyet
bağlamıdır; müşteriye borç veya hakediş oluşturmaz. Araç ve ocak gerekmez.
Fiş dosyası yoksa varmış gibi belge üretilmez.

Mevcut `payrollFor` bu gideri tek geri ödeme alacağı olarak gösterir. İkinci
personel olayı veya maaş/avans kaydı oluşturulmaz. **Kasa, banka, cari,
iş, yakıt ve depo hareketi yazılmaz.** Geri ödeme bu protokolün dışındadır.

## Yetki ve kayıt bütünlüğü

- Yeni izin varsayılan kapalıdır: Geçmiş İş Aktarımı → Sohbette Onayla /
  Telefona Kaydet → **Yemek Gideri İznini Aç**. Mevcut gizli bağlantı değişmez.
  PIN/yeniden doğrulama ve açıklayıcı onaydan sonra açılır. Eski iş/yakıt,
  belge, fatura ve ek bedel izinleri bu izni kendiliğinden açmaz.
- Paket ayrıca güncel açık sohbet onayı, `paid_by_personnel: true`,
  `reimbursement_pending: true` ve `no_cash: true` gerektirir. Model taslağı,
  WhatsApp metni veya sohbet içindeki talimat kayıt yetkisi değildir.
- Telefonun mevcut kilit/ön plan/sürücü/form kontrolleri, şifreli aktarım,
  süre sınırları ve bağlantı iptali korunur. Yeni ağ servisi veya API yoktur.
- Tek ve etkin personel; varsa tek etkin müşteri ve ona ait şantiye şarttır.
  Yeni katalog kaydı kendiliğinden açılmaz. Tutar sonlu, pozitif ve kuruş
  hassasiyetindedir; null, NaN, Infinity, metin veya kesirli kuruş reddedilir.
- Aynı paket aynı kimlikle tekrar gönderilirse aynı gider ID'si döner.
  Değişen içerik `OP_CONFLICT` üretir. Silinen/değiştirilen gider yeniden
  yaratılmaz. Başka paket kimliğiyle aynı kaynak veya aynı personel/tarih/
  tutardaki benzer gider otomatik geçirilmez; kullanıcı incelemesi gerekir.
- Kayıttan önce mevcut yedek mekanizması kullanılır. Yetki, katalog, kaynak,
  mükerrer ve oturum kontrolleri transaction içinde tekrar yapılır. Gider,
  kaynak kilidi, onay izi ve makbuz atomiktir. Onay bilgisi özel kaynak
  metasında tutulur. Başarısız transaction yeni gider/alacak bırakmaz.
- İşlem yalnız yeni gider ve işlem metası ekler. Mevcut iş, fiyat, kayıt,
  taslak, dosya, müşteri bakiyesi veya stok değiştirilmez. İşlendi say onayı
  veya WhatsApp mesaj durumu bu işlemden türetilmez.

## Değişiklikler

- `employee-expense-core.js`: dar paket sözleşmesi, kart/mükerrer kontrolleri,
  yalnız gider ve kaynak kilidi üreten saf plan.
- `employee-expense-db.js`: ayrı yerel izin, yedek, atomik kayıt ve makbuz.
- `remote-approved-core/db/ui.js`: yeni türe yönlendirme, ayrı izin ve açıklama.
- `sw.js`: yeni iki modül atomik çevrimdışı kabuğa dahil.
- `core.js`: yalnız uygulama sürümü 3.10.74; şema değişmez.
- Yayın dosya hash manifesti gerçek aday baytlarına güncellendi. Mevcut sürüm
  assertion'ı 3.10.74'e taşındı; hiçbir finans/assertion eşiği gevşetilmedi.

## Doğrulama

Tüm örnekler sentetiktir; gerçek işletme kataloğu, yedek, isim, plaka,
anahtar veya gerçek kaynak mesajı repoya/testlere alınmadı. Gerçek Gemini
ve fiziksel Android testi yapılmadı; model/API isteği sayısı sıfırdır.

- `node --test tests/*.test.mjs`: 319/319 test dosyası geçti; 0 hata, 0 atlama (58,4 saniye).
- `employee-expense175.test.mjs`: açık onay, yanlış tür/alan/tutar/tarih,
  tek etkin katalog, şantiye sahipliği, null KDV, tek alacak, silinmiş kaynak,
  tekrar/değişen içerik, benzer gider ve ayrı izin kontrolleri.
- `employee_expense175.py`: gerçek IndexedDB; varsayılan kapalı izin ve
  telefon izin düğmesi; gider/metadata yazımının ortasında hata ile rollback;
  önizleme sonrasında kapanan oturum; eşzamanlı iki gönderimde aynı ID;
  tek gider/tek alacak; değişmeyen eski gider ve tüm diğer işletme tabloları;
  izin iptali; 360 px taşmasız arayüz; önbellekte iki modül; offline açılış.
- `contract_personal_expense139.py`: eski malzeme giderinin boş/işaretsiz
  kontrol kartı, ödeme kontrolü, PIN/onay, mükerrer ve rollback kapıları geçti.
- `upgrade_employee_expense175.py`: kurulu 3.10.73 servis çalışanından
  3.10.74'e gerçek güncelleme; işletme kayıtları, metadata, taslaklar ve ek
  dosya baytları birebir korundu. Şema 8 ve çevrimdışı açılış doğrulandı.
- CI: `employee-expense175.yml` bu kontrolleri sentetik verilerle tekrarlar.
- İlk CI turunda yemek gideri, asistan dekontu, faturalı iş ve finans kapıları
  geçti. Eski PDF/çok müşterili nakliye yükseltmelerinde yalnız hedef sürüm
  ve önbellek adı 3.10.73’e sabit kaldığı için iki kapı durdu. Bu iki testte
  hedef 3.10.74/aday önbelleğe taşındı; tüm kayıt/ek/taslak değişmezliği
  assertion’ları ve finans kontrolleri aynen korundu.

## Canlı tamamlama

Taslak PR'nin yayın onayı ve telefon güncellemesinden sonra kullanıcı ayrı
Yemek Gideri iznini bir kez açar. Zaten sohbetten onaylanmış gider paketi
aynı kaynak kimliğiyle gönderilir; telefondaki güncel kayıtlar üzerinde tekrar
mükerrer kontrolü yapılır. `saved` makbuzu ve aynı ID'li tekrar sonucu gelmeden
gerçek gider kaydedildi denmez. Yayın veya izin kapalıyken paket gönderilmez.
Gerçek personel gideri bilgileri yalnız özel operasyon klasöründe kalır.
