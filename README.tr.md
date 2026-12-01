# Ege Göğü ve Denizi

Gerçek Ege kıyısında (İzmir Körfezi, Çeşme–Karaburun, Sakız, Selçuk–Kuşadası) geçen, tarayıcıda çalışan bir genel havacılık uçuş simülasyonu ve kalyon oyunu. WebGL2 ile çalışır. Kurulum, sunucu ya da derleme gerekmez: tek bir HTML dosyası açılır.

**Martı 180** ile uçarsın. Martı 180, Cessna 172 sınıfı bir uçaktır. Gerçek pistlerden ya da amfibi olarak sudan kalkar. Aşağıda körfezde, spektral FFT okyanusunun üstünde kalyonlar yarışır. İstersen kalyonu da sen kullanırsın.

> **Durum:** tamamlanmış bir hobi projesi. Yayımlandığı hâliyle bitmiştir, bakımı yapılmıyor. Sorun kayıtlarına ve katkı isteklerine cevap verilmeyebilir.

[English README](README.md)

## Hızlı başlangıç

1. Depoyu indir ya da klonla.
2. `Ege_Gogu_Deniz.html`'i güncel bir Chromium tarayıcıda (Edge ya da Chrome) aç. `veri/` klasörü HTML'in yanında durmalı (≈150 MB).
   - Ya da Releases sayfasından `Ege_Gogu_Deniz_TEK.html`'i indir. Bütün veri içine gömülüdür (≈153 MB), tek başına her yerde çalışır.
3. Açılış birkaç saniye sürer.
4. Ses, ilk tıklama ya da tuştan sonra başlar.

Denendiği ortam: Windows 11, Edge, RTX 4060 Laptop. Ölçülen kare hızı:
- 1566×803: 120 FPS.
- 2846×1703: 70–120 FPS.

## Neler var

**Dünya ve hava**
- Gerçek arazi: Copernicus DEM ve Sentinel-2.
- OSM'den binalar ve 11 pist.
- 7 hazır hava: açık, imbat, poyraz, lodos fırtınası, gün batımı, gece, sis.
- İçinden uçulan hacimli bulutlar, 3B yağmur.

**Okyanus** (Lodos Denizi motoru)
- 4 kaskatlı FFT okyanusu.
- Kalıcı köpük.
- Gerçek kıyı boyunca kıvrılan kıyı dalgası.
- Fırtınada devrilen dalga tepeleri.
- Su altı görüntüsü.

**Uçak**
- JSBSim c172p tablolarına dayalı 6 serbestlik dereceli uçuş modeli.
- FlightGear c172p modeli, kokpiti ve sesleri.
- **Amfibi sürüm:** c172p'nin hidrodinamik sistemiyle; uçak gerçek dalgalarda sallanır.

**Kalyonlar**
- 3 parkur: İzmir Körfezi Kupası, Urla Adaları Slalomu, Çeşme Fener Koşusu.
- Rakipler, hayalet tekne, madalyalar.
- 46 deniz feneri.
- Sınırsız hız (nitroyu bırakma).

**Otonom uçuş** ([docs/AUTOPILOT.md](docs/AUTOPILOT.md))
- Parktan parka insansız uçuş:
  - motoru çalıştırma;
  - gerçek OSM taksi yollarında taksi;
  - kalkış;
  - L1 güdüm ve TECS enerji kontrolüyle rota;
  - 3° yaklaşma;
  - iniş;
  - apron'a taksi;
  - motoru kapatma.
- Amfibi sudan kalkar, suya iner.
- **Devretme ve geri alma:**
  - uçarken O ile devret;
  - O ya da kumandaya dokunarak geri al.
- Haritada (M) tıklayarak iniş yeri seçilir.
- Güvenlik davranışları: pas geçme, başka meydana yönelme, motor arızasında süzülme, garip duruşu toparlama.
- Rota, süzülüş hattı ve taksi yolu canlı çizilir; ekranda bir yer istasyonu paneli var.

**Oyun**
- 10 başlangıç noktası ve hazır otonom uçuşlar.
- 7 görev; iniş puanlı.
- Anlık tekrar, harita, 4 kamera.
- 3 zorluk: ultra kolay (varsayılan), kolay, gerçekçi.
- Xbox kumandası ve tuş atama.

## Kontroller

Tam tablo [README.md](README.md#controls)'de.

Kısaca:
- **Lövye:** ok tuşları / sol çubuk.
- **Gaz:** W/S, kumandada RB/LB.
- **Fren:** boşluk / A.
- **Flap:** F/R, kumandada B/Y.
- **Kamera:** C / X.
- **Harita:** M.
- **Menü:** Esc.
- **Amfibi:** G teker, U su dümeni.
- **Otonom pilot:** O devret / geri al, haritada tıklayarak hedef seç.
- **Kalyon:** W/S gaz-fren, A/D dümen, boşluk nitro, Q drift.

**İlk kalkış (ultra kolay):**
1. P ile park frenini bırak.
2. W ile tam gaz ver.
3. 50–55 knotta aşağı ok ile lövyeyi geri çek ve tut.

## Gerçek ve yaklaşık

**Gerçek veri:**
- Arazi, uydu renkleri, arazi örtüsü.
- Bina, yol, pist ve fener konumları.
- Güneş ve Ay konumu.

**Uçuş modeli:** C172S el kitabı değerleriyle test edildi (stall, tırmanma, seyir, kalkış/iniş mesafesi, süzülme).

**Yaklaşık:**
- Deniz derinliği kıyıya uzaklıktan türetildi.
- Bazı bina yükseklikleri tahmin.
- Pervane katsayı tablolarıyla modellendi.
- Şamandıra hasar eşikleri tahmin.

**Sınırlar:**
- Oyun alanı yalnız Ege.
- 10 m uydu görüntüsü çok alçakta yumuşak görünür.
- Telsiz ve navigasyon göstergeleri boş.
- Gerçek bir Xbox kumandasıyla değil, yalnız benzetimle denendi.

## Nasıl yapıldı

**Kod:** Düz JavaScript ve GLSL. Küçük bir Python derleme betiği tek HTML dosyası ile veri paketlerini üretir. Çerçeve ya da çalışma zamanı bağımlılığı yoktur.

**Okyanus tarafı:** Lodos Denizi'nden deyim farkında bir çıkarıcıyla birebir alındı.
- 105 parçanın yalnız 22'sine yama yapıldı; hepsi belgelidir.
- **İkiz testi**, asıllarla kopyaların bit bit aynı çıktı verdiğini doğrular.

Ayrıntılar: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/BUILD.md](docs/BUILD.md), [docs/TESTING.md](docs/TESTING.md).

Depodaki bütün kod Claude (Anthropic) ile yazıldı.

## Lisans

**GPL-2.0.** Uçak modeli, göstergeler, sesler, uçuş modeli katsayıları ve hidrodinamik, GPL-2.0 lisanslı FlightGear/JSBSim c172p projesinden geliyor.

**Veri paketlerinin kendi koşulları:**
- OSM'den türetilen veriler ODbL lisanslıdır.
- Uydu, arazi ve arazi örtüsü verileri kendi atıf şartlarıyla gelir.

Ayrıntı: [LICENSE](LICENSE) ve [NOTICE.md](NOTICE.md).
