# AGENTS.md — Genomik Dizi Analizi ve Biyoinformatik Veri Yönetim Platformu (GenoTrack)

Bu dosya, projede çalışan tüm Yapay Zeka kodlama asistanları (Cursor, GitHub Copilot, Windsurf, Roo Code, Cline vb.) ve geliştiriciler için bağlayıcı proje tanımını, mimari sınırları ve zorunlu geliştirme kurallarını içerir.

---

## 1. Proje Özeti ve Kapsam

**Proje Adı:** GenoTrack — Genomik Dizi Analizi ve Biyoinformatik Veri Yönetim Platformu  
**Amaç:** Araştırma laboratuvarlarının biyolojik örnekleri (donör bilgileri maskelenmiş şekilde) ve hafif FASTA/DNA dizilerini kaydettiği, GC oranı ve nükleotid doğrulaması gibi temel biyoinformatik analizleri çalıştırdığı, varyant/mutasyon kayıtlarını sorguladığı ve rol bazlı yetkilendirme sunan tam yığın (full-stack) web uygulaması.

### Kapsam İçi (MVP)
- Laboratuvar, donör, örnek (`samples`), DNA dizisi (`sequences`), varyant (`variants`) ve analiz işi (`analysis_jobs`) yönetimi (CRUD).
- FASTA/DNA sekansı doğrulama (yalnızca geçerli bazlar: `A, T, C, G, N`) ve otomatik GC oranı (%) hesaplama.
- Rol bazlı erişim ve hassas donör verilerinin (ad-soyad, kimlik/kod, e-posta) veritabanı seviyesinde maskelenmesi.
- İndeksleme ile hızlandırılmış gen/kromozom/motif arama ve dashboard rapor ekranları.
- Sistem sağlık kontrolü (`/health`) ve temel hata loglaması.

### Kapsam Dışı (Out of Scope)
- Gigabaytlık ham FASTQ/BAM dosya yükleme veya ağır genom hizalama (alignment) işlemleri (ücretsiz bulut RAM sınırları nedeniyle yasaktır).
- Ödeme sistemi, SMS/e-posta bildirimleri, yerel mobil uygulama.

---

## 2. Teknoloji Yığını ve Ücretsiz Altyapı

- **Backend:** Python 3.11+ / FastAPI (`uvicorn`, `pydantic`, `psycopg` veya `SQLAlchemy`)
- **Frontend:** React (Vite) veya Vue 3 (Vite) — build çıktısı (`dist/`) üretimde doğrudan FastAPI üzerinden statik dosya olarak sunulur (tek konteyner, sıfır CORS sorunu).
- **Veritabanı:** PostgreSQL 15+ (Canlı ortam: **Neon** `?sslmode=require`; Yerel ortam: Docker Postgres).
- **Konteynerizasyon:** Multi-stage `Dockerfile` (Render / Hugging Face Spaces uyumlu) + yerel geliştirme için `docker-compose.yml`.
- **Kalite ve CI/CD:** `ruff` (linter/formatter), `pytest` (unit + entegrasyon testleri), GitHub Actions (`.github/workflows/ci.yml`).

---

## 3. Zorunlu Dizin ve Dosya Yapısı (ASLA DEĞİŞTİRME)

Otomatik değerlendirme hattı aşağıdaki dizin ve dosya adlarını birebir kontrol eder. Dosya adlarını değiştirme veya kök dizini bozma:

```text
repo-root/
├── SUBMISSION.json           # Makine-okunabilir teslim özeti
├── README.md                 # Kurulum, çalıştırma, canlı URL ve Trello linki
├── AGENTS.md                 # Bu kural dosyası
├── Dockerfile                # Tek komutla build/run (Frontend build + FastAPI)
├── docker-compose.yml        # Yerel geliştirme (App + PostgreSQL)
├── .env.example              # Ortam değişkeni şablonu (.env ASLA git'e eklenmez)
├── .github/
│   └── workflows/
│       └── ci.yml            # Her push/PR'da ruff + pytest çalıştırır
├── docs/
│   ├── 01_PRD.md             # Zorunlu başlıklar: ## Problem, ## Hedef Kitle, ## Kullanıcı Hikayeleri, ## MVP Kapsamı, ## Kapsam Dışı
│   ├── 02_ARCHITECTURE.md    # Zorunlu başlıklar: ## Sistem Mimarisi, ## Veritabanı Şeması (ERD), ## API Özeti, ## Mimari Kararlar (ADR)
│   ├── 03_AI_WORKFLOW.md     # Zorunlu başlıklar: ## Kullanılan YZ Araçları, ## Başarılı Prompt Örnekleri, ## YZ Hataları ve İnsan Müdahalesi
│   └── 04_TEST_REPORT.md     # Zorunlu başlıklar: ## Test Stratejisi, ## Çalıştırma Komutları, ## Test Sonuçları, ## Bilinen Kısıtlar
├── src/
│   ├── backend/              # FastAPI uygulaması, modeller, servisler, router'lar
│   ├── frontend/             # Vite + React/Vue ön yüz kaynak kodları
│   └── db/                   # PostgreSQL init/migration SQL dosyaları (şema, view, SP, UDF, roller)
└── tests/                    # Pytest birim ve entegrasyon testleri
```

---

## 4. Veritabanı (PostgreSQL) Zorunlu İsterleri

Tüm veritabanı nesneleri `src/db/` altında tekrar çalıştırılabilir (idempotent) SQL betikleri olarak tutulmalıdır:

1. **En Az 6 Varlık ve 3NF Normalizasyon (7 Çekirdek Tablo):**
   - `labs`, `users`, `donors`, `samples`, `sequences`, `variants`, `analysis_jobs`.
   - Uygun `PRIMARY KEY`, `FOREIGN KEY` (`ON DELETE RESTRICT` / `CASCADE`) ilişkileri kurulmalıdır.
2. **En Az 3 Farklı Türden En Az 5 Constraint (Kısıt):**
   - `UNIQUE` (örn. `samples.accession_code`, `users.email`)
   - `CHECK` (örn. `sequences.gc_content BETWEEN 0 AND 100`, `sequences.qc_status IN ('PENDING','PASSED','FAILED')`, `variants.position > 0`)
   - `NOT NULL` ve `DEFAULT` kısıtları.
3. **Sorgu Performansı Stratejileri:**
   - Sık sorgulanan sütunlarda B-Tree ve Composite indeksler (örn. `variants(gene_symbol, chromosome, position)`, `samples(lab_id, collected_at)`).
   - Sunum ve rapor için `EXPLAIN ANALYZE` karşılaştırma sorguları `src/db/performance_queries.sql` dosyasında saklanmalıdır.
4. **En Az 5 View (`CREATE OR REPLACE VIEW`):**
   - `vw_masked_donors` (hassas donör bilgilerini maskeli gösteren görünüm)
   - `vw_sample_sequence_summary` (örnek + sekans + QC özeti)
   - `vw_variant_risk_report` (gen bazlı yüksek riskli varyant raporu)
   - `vw_lab_activity_dashboard` (laboratuvar bazlı örnek ve analiz istatistikleri)
   - `vw_failed_qc_samples` (kalite kontrolünden kalan örneklerin listesi)
5. **En Az 2 Kullanıcı Tanımlı Fonksiyon (UDF - `CREATE OR REPLACE FUNCTION`):**
   - `fn_calculate_gc_content(seq TEXT) RETURNS NUMERIC` — DNA dizisindeki `G` ve `C` bazlarının yüzdesini hesaplar.
   - `fn_mask_sensitive_text(input_text TEXT) RETURNS TEXT` — Donör adı/kimliği gibi hassas verileri maskeler (örn. `Ahmet Yilmaz` -> `A**** Y****`).
   - *(Opsiyonel ek)* `fn_is_valid_dna(seq TEXT) RETURNS BOOLEAN` — Dizinin yalnızca `A,T,C,G,N` içerdiğini doğrular.
6. **En Az 2 Stored Procedure (`CREATE OR REPLACE PROCEDURE`):**
   - `sp_register_sample_with_sequence(...)` — Tek transaction içinde yeni örnek ve DNA dizisini kaydeder, `fn_calculate_gc_content` ile GC oranını hesaplar ve `analysis_jobs` kaydını oluşturur.
   - `sp_finalize_qc_review(...)` — Bir sekansın QC durumunu günceller ve ilgili analiz işini kapatır.
7. **Yetkilendirme ve Maskeleme:**
   - PostgreSQL rolleri tanımlanmalıdır: `genotrack_admin`, `genotrack_lab_tech`, `genotrack_researcher`.
   - `genotrack_researcher` rolünün ham `donors` tablosuna doğrudan `SELECT` yetkisi kısıtlanmalı, yalnızca `vw_masked_donors` görünümüne erişimi olmalıdır. *(Not: Neon/bulut Postgres uyumluluğu için `SUPERUSER` gerektirmeyen standart `GRANT`/`REVOKE` kullanılmalıdır.)*

---

## 5. API, Hata Yönetimi ve Test Kuralları

1. **Zorunlu Uç Nokta:** `GET /health` mutlaka bulunmalı ve veritabanı bağlantısını da doğrulayarak `{"status": "ok", "database": "connected"}` (`200 OK`) dönmelidir.
2. **Anlamlı Hata Senaryoları (Demo ve Test İçin Zorunlu):**
   - Geçersiz DNA karakteri (örn. `A,T,C,G,N` dışında karakter) gönderildiğinde `422 Unprocessable Entity` dönmelidir.
   - Aynı `accession_code` ile mükerrer örnek kaydı yapılmaya çalışıldığında `409 Conflict` dönmelidir.
   - Yetkisiz rol erişiminde `403 Forbidden` dönmelidir.
3. **Test Zorunluluğu:**
   - Her yeni API endpoint'i ve çekirdek iş mantığı için `tests/` altında mutlaka en az bir `pytest` testi yazılmalıdır.
   - Veritabanı kısıtları (`409` / `422`), UDF (`fn_calculate_gc_content`) ve SP akışları testlerle doğrulanmalıdır.

---

## 6. Güvenlik, Git ve Kodlama Standartları

- **Gizli Bilgi Hijyeni:** Veritabanı şifresi, `DATABASE_URL`, `SECRET_KEY` veya herhangi bir API anahtarı **ASLA** koda veya dokümanlara sabit (hardcoded) yazılmaz. Tüm gizli değerler ortam değişkenlerinden (`.env`) okunur ve yalnızca `.env.example` repoya eklenir.
- **Git Akışı:** `main` dalına doğrudan commit atma. Her görev için `feature/<kisa-aciklama>` veya `fix/<kisa-aciklama>` dalı aç ve Pull Request (PR) üzerinden birleştir.
- **Doğrulama:** Her kod değişikliğinden sonra şu komutların hatasız geçtiğinden emin ol:
  ```bash
  ruff check src/ tests/
  pytest -v
  ```
- **Dokümantasyon:** `docs/` altındaki 4 Markdown dosyasının zorunlu başlıklarını koru; mimari değişikliklerde `docs/02_ARCHITECTURE.md` içindeki Mermaid diyagramlarını ve ADR kayıtlarını güncelle.