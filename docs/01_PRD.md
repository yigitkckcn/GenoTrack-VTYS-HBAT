# Ürün Gereksinim Dokümanı (PRD) — GenoTrack

## Problem
Araştırma ve klinik tanı laboratuvarları biyolojik örnekleri, FASTA/DNA dizilerini ve varyant/mutasyon kayıtlarını sıklıkla dağınık elektronik tablolarda ve düz metin dosyalarında saklamaktadır. Bu yaklaşım dört temel soruna yol açmaktadır:

1. **Veri Bütünlüğü Eksikliği:** Geçersiz nükleotid karakterleri (`A, T, C, G, N` dışı bazlar), mükerrer `accession_code` kayıtları ve eksik GC oranı hesaplamaları analiz öncesi hata yaratmaktadır.
2. **Donör Mahremiyeti Riski:** Araştırmacıların yalnızca genetik bulgulara erişmesi gerekirken ham tablolardaki donör ad-soyad, kurum kodu ve e-posta verileri açık biçimde görüntülenebilmektedir.
3. **Dağınık Kalite Kontrol (QC) Akışı:** Örnek kaydı, sekans ekleme ve analiz işinin kapatılması farklı adımlarda yapıldığında yarım kalan işlemler ve tutarsız durum kayıtları oluşmaktadır.
4. **Yavaş Sorgulama:** Gen sembolü, kromozom, pozisyon ve QC durumuna göre filtreleme indeks stratejisi olmadan tablo büyüdükçe yavaşlamaktadır.

**GenoTrack**, bu sorunları PostgreSQL tabanlı 3NF veri modeli, veritabanı seviyesinde maskeleme/yetkilendirme ve tek konteynerli FastAPI + React web arayüzüyle çözer.

## Hedef Kitle
- **Sistem Yöneticisi (`admin` / `genotrack_admin`):** Laboratuvar ve kullanıcı tanımlarını yönetir, tüm tablolar üzerinde tam CRUD yetkisine sahiptir ve kritik silme işlemlerini gerçekleştirir.
- **Laboratuvar Teknisyeni (`lab_tech` / `genotrack_lab_tech`):** Donör, örnek, DNA dizisi ve varyant kayıtlarını oluşturur/günceller; atomik kayıt ve QC tamamlama saklı yordamlarını çalıştırır (`users.password_hash` alanına erişemez).
- **Araştırmacı (`researcher` / `genotrack_researcher`):** Örnek, sekans, varyant ve analiz özetlerini salt okunur inceler; donör verilerine yalnızca veritabanı seviyesinde maskelenmiş görünüm (`vw_masked_donors`) üzerinden erişir.

## Kullanıcı Hikayeleri
- **US-01 (Atomik Örnek & Dizi Kaydı):** Bir laboratuvar teknisyeni olarak, yeni bir örneği ve FASTA/DNA dizisini tek işlemde kaydetmek istiyorum; böylece GC oranı otomatik hesaplansın ve ilgili analiz işi (`PENDING`) eksiksiz açılsın.
- **US-02 (Hatalı DNA & Mükerrer Kayıt Engelleme):** Bir laboratuvar teknisyeni olarak, geçersiz DNA karakteri gönderdiğimde `422 Unprocessable Entity`, aynı `accession_code` ile kayıt denediğimde `409 Conflict` almak istiyorum; böylece veritabanı bütünlüğü korunsun.
- **US-03 (QC Tamamlama Akışı):** Bir admin veya laboratuvar teknisyeni olarak, bir sekansın QC incelemesini `PASSED` veya `FAILED` olarak sonuçlandırdığımda açık analiz işinin otomatik kapanmasını istiyorum; böylece dashboard raporları güncel kalsın.
- **US-04 (Donör Verisi Maskeleme ve RBAC):** Bir araştırmacı olarak, donör listesini açtığımda ad-soyad ve e-posta bilgilerinin `A**** Y****` ve `a****@l****.edu.tr` biçiminde maskelenmesini, doğrudan `donors` tablosuna erişimin ise veritabanı rolüyle engellenmesini istiyorum; böylece KVKK/etik gizlilik korunur.
- **US-05 (İndeksli Varyant ve QC Sorgulama):** Bir araştırmacı olarak, gen sembolü, kromozom, pozisyon aralığı veya QC durumuna göre hızlı arama yapmak ve yüksek riskli varyantları dashboard'da görmek istiyorum.
- **US-06 (Sistem Sağlık Kontrolü):** Bir geliştirici/operatör olarak, `GET /health` uç noktasından uygulamanın ve PostgreSQL bağlantısının sağlıklı olduğunu doğrulamak istiyorum.

## MVP Kapsamı
- **Veritabanı (PostgreSQL 15+):** 3NF'e uygun 7 çekirdek tablo (`labs`, `users`, `donors`, `samples`, `sequences`, `variants`, `analysis_jobs`), >=3 türde 5+ kısıt (`UNIQUE`, `CHECK`, `NOT NULL`, `DEFAULT`, `PK`/`FK`), performans indeksleri ve `EXPLAIN ANALYZE` betiği, 3 UDF, 5 View, 2 Stored Procedure ve 3 PostgreSQL rolü.
- **Backend (FastAPI + psycopg v3):** JWT kimlik doğrulama (`/api/auth/login`, `/api/auth/me`), işlem bazlı `SET LOCAL ROLE`, `GET /health`, standart hata zarfı (`401`/`403`/`404`/`409`/`422`), ve tüm varlık/rapor uç noktaları.
- **Ön Yüz (React + TypeScript + Vite + Tailwind CSS):** Giriş, Genel Bakış (KPI + başarısız QC + yüksek riskli varyantlar), Örnekler ve Diziler, Varyant Arama, Maskeli/Açık Donörler, Laboratuvarlar ve Analiz İşleri ekranları (WCAG 2.2 AA uyumlu).
- **Kalite ve Dağıtım:** `ruff` ve `pytest` test paketi, GitHub Actions CI hattı, multi-stage `Dockerfile` ve `docker-compose.yml`.

## Kapsam Dışı
- Gigabaytlık ham FASTQ/BAM dosya yüklemeleri veya ağır referans genom hizalama (alignment) işlemleri (ücretsiz bulut RAM sınırları nedeniyle yasaktır).
- Ödeme/faturalama altyapısı, SMS veya e-posta bildirim servisleri.
- Yerel iOS/Android mobil uygulaması.
- Harici kimlik sağlayıcıları (OAuth2/OIDC SSO) veya zamanlanmış dağıtık iş kuyruğu (Celery/Redis).
