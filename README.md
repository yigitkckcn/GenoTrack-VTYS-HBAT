<p align="left">
  <img src="src/frontend/public/favicon.svg" width="44" height="44" alt="GenoTrack Locus Gate logosu" />
</p>

# GenoTrack — Genomik Dizi Analizi ve Biyoinformatik Veri Yönetim Platformu

**GenoTrack**, araştırma ve klinik tanı laboratuvarlarının biyolojik örnekleri (`samples`) ve hafif FASTA/DNA dizilerini (`sequences`) kaydettiği, GC oranı ve nükleotid doğrulaması gibi biyoinformatik analizleri (`analysis_jobs`) çalıştırdığı, varyant/mutasyon kayıtlarını (`variants`) indekslerle hızlandırılmış biçimde sorguladığı ve donör verilerini veritabanı seviyesinde maskeleyen rol bazlı tam yığın (FastAPI + React + PostgreSQL) web platformudur.

---

## Ekran Görüntüleri

### 1. Laboratuvar Genel Bakışı (`/` — `vw_lab_activity_dashboard`, `vw_failed_qc_samples`, `vw_variant_risk_report`)
Sağlık kontrolü (`/health`), 4 özet KPI kartı, laboratuvar bazlı QC dağılım çubukları, kalite kontrolden kalan örnekler ve yüksek riskli varyant raporu tek bakışta izlenir.

![Laboratuvar Genel Bakışı](docs/screenshots/02-dashboard.png)

### 2. Veritabanı Seviyesi Donör Maskeleme (`/donors` — `vw_masked_donors` & `fn_mask_sensitive_text`)
`genotrack_researcher` rolü ham `donors` tablosuna erişemez; veritabanı görünümü üzerinden ad-soyad (`A**** Y****`, `Ç**** Ö****`) ve e-posta verilerini salt okunur maskeli görür.

![Maskeli Donör Görünümü](docs/screenshots/03-donors-masked.png)

### 3. Atomik Örnek + DNA Dizisi Kaydı ve `422` Doğrulaması (`/samples` — `sp_register_sample_with_sequence`)
Canlı nükleotid bileşimi ve `GC%` önizlemesi ile birlikte geçersiz baz (`ATGX`) gönderildiğinde sunucu `422 INVALID_DNA_SEQUENCE` hatasını döndürür ve kullanıcı girdisini korur.

![Örnek Kaydı ve DNA Doğrulama](docs/screenshots/04-samples-validation.png)

### 4. İndeksli Varyant ve Motif Arama (`/variants` — `idx_variants_gene_chr_pos`)
Gen sembolü, kromozom, pozisyon aralığı, DNA motifi ve klinik önem seviyesine göre filtrelenebilir varyant listesi.

![Varyant ve Motif Arama](docs/screenshots/05-variants.png)

### 5. Rol Bazlı Giriş Ekranı (`/login`)
Koda sabit şifre gömülmeden değerlendiriciler için 3 rolün yetki özetini sunan klinik giriş arayüzü.

![Giriş Ekranı](docs/screenshots/01-login.png)

---

## Hızlı Başlangıç (`./run.sh`)

Tek komutla tüm yığını (Docker varsa Compose, yoksa yerel `.venv` + Vite `dist/` + PostgreSQL) ayağa kaldırabilirsiniz:

```bash
chmod +x run.sh
./run.sh            # Docker çalışıyorsa Docker Compose, değilse yerel mod
./run.sh --local    # Yerel .venv + Vite dist + geçici .pgdata PostgreSQL
./run.sh --docker   # Zorunlu Docker Compose (db + app)
./run.sh --rebuild  # Ön yüzü yeniden derleyip başlatır
```

Uygulama `http://127.0.0.1:8000` adresinde açılır (`GET /health` → `{"status":"ok","database":"connected"}`).

### Demo Hesaplar ve Şifreler
Güvenlik kuralları gereği ([AGENTS.md](AGENTS.md)) SQL veya kaynak koda şifre gömülmez; [07_seed.sql](src/db/07_seed.sql) kullanıcıları `!LOCKED!` açar ve uygulama başlarken `.env` içindeki `SEED_DEMO_PASSWORD` değerini `bcrypt` ile hash'ler (`./run.sh --local` varsayılanı: **`ChangeMeDemo123!`**).

| Rol | PostgreSQL Rolü | E-posta | Yerel Varsayılan Parola | Yetki Özeti |
|---|---|---|---|---|
| **Yönetici (`admin`)** | `genotrack_admin` | `admin@genotrack.local` | `ChangeMeDemo123!` | Tam CRUD, laboratuvar yönetimi, silme |
| **Lab teknisyeni (`lab_tech`)** | `genotrack_lab_tech` | `tech@genotrack.local` | `ChangeMeDemo123!` | Örnek/dizi kaydı (SP), QC tamamlama, varyant girişi |
| **Araştırmacı (`researcher`)** | `genotrack_researcher` | `researcher@genotrack.local` | `ChangeMeDemo123!` | Salt okunur analiz ve `vw_masked_donors` maskeli görünümü |

---

## Canlı Erişim ve Proje Bağlantıları
- **GitHub Deposu:** https://github.com/yigitkckcn/GenoTrack-VTYS-HBAT
- **Son Yeşil CI Koşusu:** https://github.com/yigitkckcn/GenoTrack-VTYS-HBAT/actions/runs/51988333916
- **Canlı Uygulama (Render):** https://genotrack-vtys-hbat.onrender.com
- **Health Check:** https://genotrack-vtys-hbat.onrender.com/health
- **Trello / Proje Panosu:** https://trello.com/b/uD0Xj7LR/genotrack-vtys-proje-panosu
- **Demo Videosu (YouTube Unlisted):** https://youtu.be/8W02YWZ3G3U

### Ekip Üyeleri
| Ad Soyad | Öğrenci No | GitHub | Rol |
|---|---|---|---|
| **Yiğit Küçükçöne** | `242802068` | [@yigitkckcn](https://github.com/yigitkckcn) | Veritabanı Mimarisi, Backend & Ön Yüz |
| **Umut Can Demir** | `242802036` | [@UmutD385](https://github.com/UmutD385) | Backend, DevOps, Test & Proje Yönetimi |

---

## Ders İsterleri Kapsam Eşlemesi

| İster Grubu | Karşılık Gelen GenoTrack Bileşeni | Konum |
|---|---|---|
| **7 Varlık (3NF) & Anahtarlar** | `labs`, `users`, `donors`, `samples`, `sequences`, `variants`, `analysis_jobs` | [src/db/01_schema.sql](src/db/01_schema.sql) |
| **5+ Kısıt (>=3 Tür)** | `PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `CHECK`, `NOT NULL`, `DEFAULT` | [src/db/01_schema.sql](src/db/01_schema.sql) |
| **Sorgu Performansı** | Composite B-Tree, Partial ve `pg_trgm` GIN indeksleri + `EXPLAIN ANALYZE` | [src/db/02_indexes.sql](src/db/02_indexes.sql), [src/db/performance_queries.sql](src/db/performance_queries.sql) |
| **3 UDF** | `fn_is_valid_dna`, `fn_calculate_gc_content`, `fn_mask_sensitive_text` | [src/db/03_functions.sql](src/db/03_functions.sql) |
| **5 View** | `vw_masked_donors`, `vw_sample_sequence_summary`, `vw_variant_risk_report`, `vw_lab_activity_dashboard`, `vw_failed_qc_samples` | [src/db/04_views.sql](src/db/04_views.sql) |
| **2 Stored Procedure** | `sp_register_sample_with_sequence`, `sp_finalize_qc_review` | [src/db/05_procedures.sql](src/db/05_procedures.sql) |
| **Yetkilendirme & Maskeleme** | `genotrack_admin`, `genotrack_lab_tech`, `genotrack_researcher` + `SET LOCAL ROLE` | [src/db/06_roles.sql](src/db/06_roles.sql), [src/backend/db.py](src/backend/db.py) |
| **Ön Yüz (Unslop + WCAG 2.2 AA)** | React 18 + Vite + Tailwind CSS + "Locus Gate" SVG marka işareti | [src/frontend/](src/frontend/) |
| **Konteyner, CI & Dokümantasyon** | Multi-stage `Dockerfile`, `docker-compose.yml`, CI (`lint`+`pytest`+`vite`+`docker`), `docs/01..04.md` | [Dockerfile](Dockerfile), [docker-compose.yml](docker-compose.yml), [docs/](docs/) |

### Sorgu Performansı Özeti (`EXPLAIN ANALYZE`, 10.000 Sekans & 50.000 Varyant)
- **Q1 (`idx_variants_gene_chr_pos`):** `2.450 ms` → **`0.222 ms`** (`580` → `70` shared buffers, **11.0× hız**)
- **Q2 (`idx_samples_lab_collected`):** `0.553 ms` → **`0.074 ms`** (`135` → `100` shared buffers, `Sort` elendi)
- **Q3 (`idx_sequences_qc_status`):** `2.316 ms` → **`0.037 ms`** (`1539` → `22` shared buffers, **62.6× hız**)

---

## Docker ile Çalıştırma ve Canlıya Alma (Render + Neon)

### Docker Compose (Yerel)
```bash
cp .env.example .env
# .env içinde POSTGRES_PASSWORD, JWT_SECRET_KEY ve SEED_DEMO_PASSWORD değerlerini güncelleyin.
docker compose up --build
```

### Canlıya Alma (Render + Neon PostgreSQL)
1. **Neon** üzerinde ücretsiz bir PostgreSQL 16 veritabanı oluşturun ve `?sslmode=require` içeren bağlantı adresini kopyalayın.
2. **Render** üzerinde **Web Service** → **Docker** (`Dockerfile`) seçerek bu depoyu bağlayın.
3. **Environment Variables** bölümüne şu değişkenleri ekleyin:
   - `DATABASE_URL`: `postgresql://neondb_owner:<sifre>@<host>.neon.tech/neondb?sslmode=require`
   - `JWT_SECRET_KEY`: En az 32 karakterlik rastgele gizli anahtar
   - `AUTO_INIT_DB`: `true` *(ilk açılışta `src/db/01..07.sql` betiklerini idempotent uygular)*
   - `SEED_DEMO_PASSWORD`: Demo hesaplar için güçlü parola
   - `DB_ROLE_ENFORCEMENT`: `strict` *(Neon rol kısıtı olursa `app_only`)*
4. Dağıtım tamamlandığında `https://<uygulama>.onrender.com/health` adresini doğrulayın ve [SUBMISSION.json](SUBMISSION.json) ile bu README'deki canlı URL alanlarını güncelleyin.

---

## Kalite, Test ve Teslimat Komutları
```bash
ruff check src/ tests/
pytest -v
cd src/frontend && npm run typecheck && npm run build
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f src/db/performance_queries.sql
```

Teslimat sırasında kök dizinde `repo_bundle.txt` ve `git_history.txt` üretmek için (`.gitignore` içinde tutulduğundan repoya eklenmez):
```bash
npx repomix --output repo_bundle.txt
git log --pretty=format:"%h | %ad | %an | %s" --date=short --stat > git_history.txt
```
