# GenoTrack — Genomik Dizi Analizi ve Biyoinformatik Veri Yönetim Platformu

## Proje Özeti
**GenoTrack**, araştırma laboratuvarlarının donör bilgilerini veritabanı seviyesinde maskeleyerek biyolojik örnekleri (`samples`) ve hafif FASTA/DNA dizilerini (`sequences`) kaydettiği, GC oranı ve nükleotid doğrulaması gibi biyoinformatik analizleri (`analysis_jobs`) çalıştırdığı, varyant kayıtlarını (`variants`) indekslerle hızlandırılmış biçimde sorguladığı ve rol bazlı yetkilendirme (`admin`, `lab_tech`, `researcher`) sunan tam yığın bir web platformudur.

## Canlı Erişim ve Proje Bağlantıları
- **GitHub Deposu:** https://github.com/yigitkckcn/GenoTrack-VTYS-HBAT
- **Son Yeşil CI Koşusu:** https://github.com/yigitkckcn/GenoTrack-VTYS-HBAT/actions/runs/49634436863
- **Canlı Uygulama (Render):** https://genotrack-demo.onrender.com *(deploy sonrası güncelleyin)*
- **Health Check:** https://genotrack-demo.onrender.com/health *(deploy sonrası güncelleyin)*
- **Trello / Proje Panosu:** https://trello.com/b/ornek-genotrack-panosu *(pano linki ile güncelleyin)*
- **Demo Videosu (YouTube Unlisted):** https://youtu.be/ornek-liste-disi-video *(video linki ile güncelleyin)*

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
| **Konteyner, CI & Dokümantasyon** | Multi-stage `Dockerfile`, `docker-compose.yml`, CI (`lint`+`pytest`+`vite`+`docker`), `docs/01..04.md` | [Dockerfile](Dockerfile), [docker-compose.yml](docker-compose.yml) |

## Docker ile Tek Komutta Çalıştırma
```bash
cp .env.example .env
# .env içinde POSTGRES_PASSWORD, JWT_SECRET_KEY ve SEED_DEMO_PASSWORD değerlerini güncelleyin.
docker compose up --build
```
Uygulama `http://localhost:8000` adresinden React arayüzünü ve `/api/*`, `/health` uç noktalarını tek konteynerde sunar.

## Canlıya Alma (Render + Neon PostgreSQL)
1. **Neon** üzerinde ücretsiz bir PostgreSQL 16 veritabanı oluşturun ve `?sslmode=require` içeren bağlantı adresini kopyalayın.
2. **Render** üzerinde **Web Service** → **Docker** (`Dockerfile`) seçerek bu depoyu bağlayın.
3. Render **Environment Variables** bölümüne şu değişkenleri ekleyin:
   - `DATABASE_URL`: `postgresql://neondb_owner:<sifre>@<host>.neon.tech/neondb?sslmode=require`
   - `JWT_SECRET_KEY`: En az 32 karakterlik rastgele gizli anahtar
   - `AUTO_INIT_DB`: `true` *(ilk açılışta `src/db/01..07.sql` betiklerini idempotent uygular)*
   - `SEED_DEMO_PASSWORD`: Demo hesapları (`admin@genotrack.local`, `tech@genotrack.local`, `researcher@genotrack.local`) için parola
   - `DB_ROLE_ENFORCEMENT`: `strict` *(Neon rol kısıtı olursa `app_only`)*
4. Dağıtım tamamlandığında `https://<uygulama>.onrender.com/health` adresinin `{"status":"ok","database":"connected"}` döndüğünü doğrulayın ve [SUBMISSION.json](SUBMISSION.json) ile bu README'deki canlı URL alanlarını güncelleyin.

## Yerel Geliştirme (Docker Olmadan)
```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
cd src/frontend && npm ci && npm run build && cd ../..

for f in src/db/0*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done
uvicorn src.backend.main:app --host 0.0.0.0 --port 8000
```

## Kalite, Test ve Performans Komutları
```bash
ruff check src/ tests/
pytest -v
cd src/frontend && npm run typecheck && npm run build
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f src/db/performance_queries.sql
```

## Teslimat Paketi Oluşturma (Bölüm 7)
Teslim sırasında kök dizinde aşağıdaki komutlarla `repo_bundle.txt` ve `git_history.txt` üretilebilir (`.gitignore` içinde tutulduğundan repoya eklenmez):
```bash
npx repomix --output repo_bundle.txt
git log --pretty=format:"%h | %ad | %an | %s" --date=short --stat > git_history.txt
```
