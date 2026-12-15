# GenoTrack — Genomik Dizi Analizi ve Biyoinformatik Veri Yönetim Platformu

## Proje Özeti
**GenoTrack**, araştırma laboratuvarlarının donör bilgilerini veritabanı seviyesinde maskeleyerek biyolojik örnekleri (`samples`) ve hafif FASTA/DNA dizilerini (`sequences`) kaydettiği, GC oranı ve nükleotid doğrulaması gibi biyoinformatik analizleri (`analysis_jobs`) çalıştırdığı, varyant kayıtlarını (`variants`) indekslerle hızlandırılmış biçimde sorguladığı ve rol bazlı yetkilendirme (`admin`, `lab_tech`, `researcher`) sunan tam yığın bir web platformudur.

> **Durum Notu:** Faz 1 (veritabanı çekirdeği, kimlik doğrulama, RBAC, `/health`, CI hattı ve proje dokümantasyonu) tamamlanmıştır; Faz 2 (kalan CRUD/SP/rapor uç noktaları), Faz 3 (React + Vite ön yüz) ve Faz 4 (`Dockerfile` / `docker-compose.yml` / canlıya alma) sıradaki fazlarda eklenecektir.

## Canlı Erişim ve Proje Bağlantıları
*(Canlı dağıtım, Trello panosu ve liste dışı demo videosu yayınlandığında güncellenecek şablon alanlar)*
- **Canlı Uygulama:** https://genotrack-demo.onrender.com
- **Health Check:** https://genotrack-demo.onrender.com/health
- **GitHub Deposu:** https://github.com/ekip-adi/GenoTrack-VTYS-HBAT
- **Trello / Proje Panosu:** https://trello.com/b/ornek-genotrack-panosu
- **Demo Videosu (YouTube Unlisted):** https://youtu.be/ornek-liste-disi-video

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
| **YZ Süreci & Dokümantasyon** | `AGENTS.md`, `SUBMISSION.json`, `.github/workflows/ci.yml`, `docs/01..04.md` | [docs/](docs/) |

## Kurulum ve Yerel Çalıştırma

### 1. Ortam Değişkenlerini Hazırlayın
```bash
cp .env.example .env
# .env içinde DATABASE_URL, JWT_SECRET_KEY ve SEED_DEMO_PASSWORD değerlerini güncelleyin.
```

### 2. Sanal Ortam ve Bağımlılıklar
```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
```

### 3. Veritabanı Betiklerini Uygulayın (PostgreSQL 15+)
```bash
for f in src/db/0*.sql; do
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"
done
```

### 4. Uygulamayı Başlatın ve Doğrulayın
```bash
uvicorn src.backend.main:app --host 0.0.0.0 --port 8000
curl http://localhost:8000/health
```

## Kalite, Test ve Performans Komutları
```bash
ruff check src/ tests/
pytest -v
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f src/db/performance_queries.sql
```

## Teslimat Paketi Oluşturma (Bölüm 7)
Teslim sırasında kök dizinde aşağıdaki komutlarla `repo_bundle.txt` ve `git_history.txt` üretilebilir (`.gitignore` içinde tutulduğundan repoya eklenmez):
```bash
npx repomix --output repo_bundle.txt
git log --pretty=format:"%h | %ad | %an | %s" --date=short --stat > git_history.txt
```
