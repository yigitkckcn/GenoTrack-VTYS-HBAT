# Sistem Mimarisi ve Tasarım — GenoTrack

## Sistem Mimarisi
GenoTrack, üretimde **tek konteyner** yaklaşımıyla çalışır: React + TypeScript (Vite) ön yüzü derlenerek (`dist/`) FastAPI uygulaması tarafından sunulur; REST API istekleri aynı kök altından (`/api/*`, `/health`) karşılandığı için üretimde CORS ek yükü oluşmaz. Kimliği doğrulanmış her API isteği, işlem (transaction) başında `SET LOCAL ROLE` ile PostgreSQL rolüne geçiş yapar.

```mermaid
graph LR
    Browser[Tarayıcı / React SPA] -->|HTTPS / JSON + JWT| API[FastAPI Backend]
    API -->|GET /health| Health[Sağlık Kontrolü]
    API -->|PyJWT + bcrypt| Auth[Uygulama RBAC Katmanı]
    Auth -->|psycopg3 Pool + SET LOCAL ROLE| PG[(PostgreSQL 15+ / Neon)]
    PG --> Tables[7 Çekirdek Tablo - 3NF]
    PG --> Views[5 Rapor & Maskeleme View]
    PG --> Routines[3 UDF & 2 Stored Procedure]
```

### Katman Sorumlulukları
- **Katmanlı Tek Konteyner (`Dockerfile` & `docker-compose.yml`, Faz 4 — Aktif):** `node:20-alpine` aşamasında Vite üretim paketi derlenir, `python:3.12-slim` aşamasında kök yetkisiz `appuser` ile FastAPI tarafından sunulur. `AUTO_INIT_DB=true` seçildiğinde ilk açılışta `01..07.sql` idempotent uygulanır.
- **Sunum Katmanı (`src/frontend/`, Faz 3 — Aktif):** `heydamir/unslop` tasarım kuralları ve `kaankiziltug/logo-design-skill` geometrik marka işareti ("Locus Gate") ile geliştirilen, WCAG 2.2 AA uyumlu React 18 + TypeScript + Tailwind CSS SPA. `dist/` çıktısı FastAPI tarafından statik sunulur (`/api/*` ve `/health` korumalı SPA fallback). İstemci tarafında canlı FASTA/GC% bileşim önizlemesi sunar; ancak son doğrulamayı her zaman sunucu/veritabanı sınırına bırakır.
- **Uygulama Katmanı (`src/backend/`):** Pydantic v2 ile sınır doğrulaması (`extra="forbid"`), standart hata zarfı (`{"error": {"code", "message", "details"}}`), `4xx/5xx` HTTP hata loglaması ve PostgreSQL `SQLSTATE` → HTTP durum kodu (`22023/23514` → `422`, `23505/23503` → `409`, `42501` → `403`, `P0002` → `404`) eşlemesi.
- **Veri Katmanı (`src/db/`):** İdempotent SQL betikleri (`01_schema.sql`..`07_seed.sql`) ile tanımlanan 3NF tablolar, indeksler, fonksiyonlar, görünümler, saklı yordamlar ve en az ayrıcalık (`least privilege`) prensipli roller.

---

## Veritabanı Şeması (ERD)

```mermaid
erDiagram
    labs {
        bigint id PK
        text code UK
        text name
        text institution
        text city
        boolean is_active
        timestamptz created_at
    }
    users {
        bigint id PK
        bigint lab_id FK
        text email UK
        text full_name
        text password_hash
        text role
        boolean is_active
        timestamptz created_at
    }
    donors {
        bigint id PK
        text external_code UK
        text full_name
        text email
        smallint birth_year
        text biological_sex
        boolean consent_status
        timestamptz created_at
    }
    samples {
        bigint id PK
        text accession_code UK
        bigint lab_id FK
        bigint donor_id FK
        bigint collected_by_user_id FK
        text sample_type
        timestamptz collected_at
        text notes
        timestamptz created_at
    }
    sequences {
        bigint id PK
        bigint sample_id FK
        text fasta_header
        text raw_sequence
        integer sequence_length
        numeric gc_content
        text qc_status
        text qc_notes
        timestamptz created_at
        timestamptz reviewed_at
    }
    variants {
        bigint id PK
        bigint sequence_id FK
        text gene_symbol
        text chromosome
        bigint position
        text ref_allele
        text alt_allele
        text clinical_significance
        numeric risk_score
        timestamptz detected_at
    }
    analysis_jobs {
        bigint id PK
        bigint sequence_id FK
        bigint requested_by_user_id FK
        bigint reviewed_by_user_id FK
        text job_type
        text status
        text result_summary
        timestamptz created_at
        timestamptz completed_at
    }

    labs ||--o{ users : "employs"
    labs ||--o{ samples : "collects"
    donors ||--o{ samples : "provides"
    users ||--o{ samples : "registers"
    samples ||--o{ sequences : "yields"
    sequences ||--o{ variants : "contains"
    sequences ||--o{ analysis_jobs : "triggers"
    users ||--o{ analysis_jobs : "requests_or_reviews"
```

### Veri Bütünlüğü, Kısıtlar ve 3NF Özeti
- **3NF Normalizasyonu:** Her tablo atomik sütunlara ve tekil birincil anahtara (`BIGINT GENERATED ALWAYS AS IDENTITY`) sahiptir; `donors` doğrudan laboratuvara bağlanmayıp çoktan-çoğa bağ `samples` üzerinden kurulmuştur. `sequence_length`, `GENERATED ALWAYS AS (char_length(raw_sequence)) STORED` türetilmiş sütunudur.
- **Kısıt Türleri (>=5 farklı tür):** `PRIMARY KEY` (`pk_*`), `FOREIGN KEY` (`ON DELETE RESTRICT` ve `ON DELETE CASCADE`), `UNIQUE` (`uq_labs_code`, `uq_users_email`, `uq_donors_external_code`, `uq_samples_accession_code`, `uq_variants_seq_locus`), `CHECK` (`chk_sequences_valid_dna`, `chk_sequences_gc_range`, `chk_sequences_qc_status`, `chk_variants_position_positive`, `chk_variants_alleles_valid`, `chk_users_role`, `chk_donors_birth_year`, `chk_jobs_completed_ts`), `NOT NULL` ve `DEFAULT`.

### Veritabanı Programlama ve Güvenlik Nesneleri
| Kategori | Nesneler | Görev |
|---|---|---|
| **3 UDF (`03_functions.sql`)** | `fn_is_valid_dna`, `fn_calculate_gc_content`, `fn_mask_sensitive_text` | FASTA/DNA doğrulama, `N` hariç GC% (`(G+C)/(A+T+C+G)*100`), Türkçe Unicode & e-posta maskeleme |
| **5 View (`04_views.sql`)** | `vw_masked_donors`, `vw_sample_sequence_summary`, `vw_variant_risk_report`, `vw_lab_activity_dashboard`, `vw_failed_qc_samples` | Maskeli donör erişimi, örnek-sekans özeti, yüksek riskli varyant raporu, CTE'li lab panosu, kalan QC listesi |
| **2 Stored Procedure (`05_procedures.sql`)** | `sp_register_sample_with_sequence`, `sp_finalize_qc_review` | Atomik örnek+dizi+iş kaydı ve QC tamamlama + açık iş kapatma (`SECURITY INVOKER`) |
| **3 Rol (`06_roles.sql`)** | `genotrack_admin`, `genotrack_lab_tech`, `genotrack_researcher` | `NOLOGIN` roller; `researcher` için `donors`/`users` `REVOKE ALL` ve yalnızca `vw_masked_donors` erişimi |

### Sorgu Performans Stratejisi ve `EXPLAIN (ANALYZE, BUFFERS)` Sonuçları
`src/db/performance_queries.sql` betiği `BEGIN; ... ROLLBACK;` bloğu içinde 10.000 örnek/sekans ve 50.000 varyant üreterek gerçek PostgreSQL 16 planlayıcısı üzerinde ölçülmüştür:

| Sorgu | Kullanılan İndeks | Önce (Seq Scan) | Sonra (İndeksli) | Kazanım |
|---|---|---|---|---|
| **Q1:** `variants` gen + kromozom + pozisyon aralığı | `idx_variants_gene_chr_pos` | `2.450 ms` · `580 buffers` | `0.222 ms` · `70 buffers` (`Bitmap Index Scan`) | **11.0× hız**, %87.9 daha az blok |
| **Q2:** `samples` laboratuvar + son 30 gün (`LIMIT 50`) | `idx_samples_lab_collected` | `0.553 ms` · `135 buffers` (`Sort`) | `0.074 ms` · `100 buffers` (`Index Scan`, sortsiz) | **7.5× hız**, sıralama maliyeti kalktı |
| **Q3:** `sequences` `qc_status = 'FAILED'` (`LIMIT 25`) | `idx_sequences_qc_status` | `2.316 ms` · `1539 buffers` (`Sort`) | `0.037 ms` · `22 buffers` (`Index Scan`, sortsiz) | **62.6× hız**, %98.6 daha az blok |
| **Q4:** `sequences` `LIKE '%GATTACACCGGTTA%'` | `idx_sequences_raw_trgm` (GIN) | `24.540 ms` · `1539 buffers` | `26.734 ms` · `1873 buffers` (`Bitmap Index Scan`) | 4 bazlı DNA alfabesinde $4^3=64$ trigram doygunluğu nedeniyle uzun dizilerde seçicilik düşer (kısa barkodlarda etkilidir) |

---

## API Özeti

### Standart Zarf ve Hata Kodları
- **Sayfalama:** `?page=1&page_size=20` → `{"data": [...], "pagination": {"page", "page_size", "total_items", "total_pages"}}`
- **Hata Zarfı:** `{"error": {"code": "...", "message": "...", "details": ...}}` (`401 UNAUTHORIZED`, `403 FORBIDDEN_ROLE`, `404 NOT_FOUND`, `409 CONFLICT`, `422 INVALID_DNA_SEQUENCE / VALIDATION_ERROR`)

### Uç Nokta Kataloğu
| Uç Nokta | Yöntem | Yetkili Roller | Durum | Açıklama |
|---|---|---|---|---|
| `/health` | `GET` | Herkese Açık | Faz 1 (Aktif) | `SELECT 1` ile DB doğrulaması (`200` / `503`) |
| `/api/auth/login` | `POST` | Herkese Açık | Faz 1 (Aktif) | `users` + `bcrypt` doğrulaması, `HS256` JWT üretimi |
| `/api/auth/me` | `GET` | Tüm Roller | Faz 1 (Aktif) | Geçerli kullanıcı profili |
| `/api/labs` | `GET`, `POST`, `PATCH` | `GET`: Tümü · Yazma: `admin` | Faz 2 (Aktif) | Laboratuvar yönetimi |
| `/api/donors` | `GET`, `POST`, `PATCH`, `DELETE` | `researcher` → `vw_masked_donors` · `DELETE`: `admin` | Faz 2 (Aktif) | Maskeli vs tam donör erişimi |
| `/api/samples`, `/api/samples/register-with-sequence` | `GET`, `POST`, `DELETE` | `GET`: Tümü · Yazma: `admin`, `lab_tech` · `DELETE`: `admin` | Faz 2 (Aktif) | Örnek listeleme ve `CALL sp_register_sample_with_sequence(...)` (`409` / `422`) |
| `/api/sequences`, `/api/sequences/{id}/qc` | `GET`, `POST`, `PATCH` | `GET`: Tümü · Yazma/QC: `admin`, `lab_tech` | Faz 2 (Aktif) | Motif araması ve `CALL sp_finalize_qc_review(...)` |
| `/api/variants` | `GET`, `POST`, `PATCH`, `DELETE` | `GET`: Tümü · Yazma: `admin`, `lab_tech` · `DELETE`: `admin` | Faz 2 (Aktif) | İndeksli gen/kromozom/pozisyon arama ve CRUD |
| `/api/analysis-jobs`, `/api/reports/*` | `GET`, `POST` | `GET`: Tümü · İş: `admin`, `lab_tech` | Faz 2 (Aktif) | İş geçmişi ve 3 dashboard view uç noktası |

---

## Mimari Kararlar (ADR)

### ADR-01: ORM/Alembic Yerine Senkron `psycopg` v3 + İdempotent SQL Betikleri
- **Bağlam:** Proje hem PostgreSQL'e özgü `CALL sp_...` (`OUT` parametreli), UDF ve View yapılarını hem de işlem bazlı `SET LOCAL ROLE` zorlamasını gerektirir.
- **Karar:** `SQLAlchemy` + `Alembic` yerine `psycopg[binary]` v3 + `psycopg_pool.ConnectionPool` ve numaralı idempotent SQL betikleri (`src/db/01..07.sql`) seçildi.
- **Gerekçe:** `psycopg` v3 `CALL` çıktısını doğrudan satır olarak okur, şema senkronizasyon kaymasını önler ve `with conn.transaction():` içinde `SET LOCAL ROLE` kullanımını yalınlaştırır.

### ADR-02: Tek Konteynerde FastAPI Üzerinden Statik Sunulan React + Vite SPA
- **Bağlam:** Ücretsiz bulut ortamlarında ayrı frontend/backend servisleri soğuk başlatma ve CORS karmaşıklığı yaratır.
- **Karar:** React 18 + TypeScript + Vite çıktısı (`dist/`) üretimde doğrudan FastAPI tarafından sunulacaktır.
- **Gerekçe:** Tek `Dockerfile`, sıfır CORS yapılandırması ve Pydantic v2 kontratlarıyla eşleşen TypeScript tip güvenliği sağlar.

### ADR-03: Çift Katmanlı RBAC (`PyJWT`/`bcrypt` + PostgreSQL `SET LOCAL ROLE`)
- **Bağlam:** Donör verilerinin yalnızca API kodunda değil veritabanı seviyesinde de araştırmacı rolünden gizlenmesi zorunludur.
- **Karar:** API katmanında `require_roles` + `vw_masked_donors` yönlendirmesi uygulanırken, DB katmanında `SET LOCAL ROLE` ile `genotrack_researcher` rolünün ham `donors` ve `users` tablolarına `SELECT` yetkisi kapatıldı (`security_invoker = false` görünümlerle güvenli maskeleme).
- **Gerekçe:** Neon `-pooler` uyumluluğu için oturum bazlı `SET ROLE` yerine işlem bazlı `SET LOCAL ROLE` kullanıldı; `SUPERUSER` gerektirmeden gerçek `42501 InsufficientPrivilege` koruması elde edildi.

### ADR-04: DNA Motif Aramaları İçin B-Tree Yerine `pg_trgm` GIN İndeksi
- **Bağlam:** `sequences.raw_sequence` alanı kilobaytlarca DNA metni içerebilir ve `%MOTIF%` araması gerektirir.
- **Karar:** `raw_sequence` üzerinde B-Tree yerine `pg_trgm` (`gin_trgm_ops`) GIN indeksi ve yetki korumalı kurulum bloğu tercih edildi.
- **Gerekçe:** PostgreSQL B-Tree indeksleri 2.704 bayt üstü değerlerde hata verir ve baştan joker karakterli `LIKE '%...'` sorgularını hızlandırmaz.
