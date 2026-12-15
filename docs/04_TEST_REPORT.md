# Test ve Kalite Güvencesi Raporu — GenoTrack

## Test Stratejisi
Faz 1 ve Faz 2 kapsamında testler üç katmanda kurgulanmıştır:

1. **Veritabanı ve SQL Nesne Doğrulaması (`tests/test_db_objects.py` + `psql`):**
   - `src/db/01..07.sql` betiklerinin art arda iki kez hatasız çalışması (idempotency).
   - 7 çekirdek tablo, 5 view, 3 UDF, 2 stored procedure ve 3 PostgreSQL rolünün varlık kontrolü.
   - `fn_is_valid_dna`, `fn_calculate_gc_content` (`N` hariç payda, tümü `N` -> `0.00`, geçersiz baz -> `22023`) ve `fn_mask_sensitive_text` (Türkçe Unicode `Çağrı Öztürk`, tek karakter, e-posta, `NULL`) uç durum testleri.
   - `sp_register_sample_with_sequence` ve `sp_finalize_qc_review` atomik iş akışları ile `23505` (mükerrer `accession_code`), `22023` (geçersiz DNA / geçersiz QC durumu) ve `P0002` (olmayan sekans) hata kodları.
   - `SET LOCAL ROLE` ile doğrudan veritabanı RBAC testleri (`genotrack_researcher` için `donors` ve `users` üzerinde `42501 InsufficientPrivilege`, `vw_masked_donors` üzerinde başarılı maskeli okuma; `genotrack_lab_tech` için `users.password_hash` erişim engeli).
2. **FastAPI Kimlik Doğrulama, İş Mantığı ve RBAC Entegrasyon Testleri (`tests/test_health_and_auth.py`, `tests/test_donors_rbac.py`, `tests/test_samples_sequences.py`, `tests/test_variants_reports.py`):**
   - `GET /health` → `200 OK` ve `{"status": "ok", "database": "connected"}`.
   - 3 rol (`admin`, `lab_tech`, `researcher`) için `POST /api/auth/login` ve `GET /api/auth/me` (`401` standart hata zarfı dahil).
   - `/api/labs` ve `/api/donors`: `researcher` rolünün `?masked=false` parametresinde bile her zaman `vw_masked_donors` görmesi, yazma/silme isteklerinde `403`, bağlı örneği olan donör silinmesinde `409`.
   - `/api/samples/register-with-sequence` ve `/api/sequences/{id}/qc`: geçerli FASTA ile atomik kayıt + GC% hesaplama (`201`), geçersiz DNA (`422 INVALID_DNA_SEQUENCE`), mükerrer `accession_code` (`409 CONFLICT`), QC tamamlama ile açık `analysis_jobs` kapatma (`200`), motif araması.
   - `/api/variants`, `/api/analysis-jobs` ve `/api/reports/*`: indeksli gen/kromozom/pozisyon/motif arama, `position <= 0` / aynı alel (`422`), mükerrer lokus (`409`), `MOTIF_SCAN` iş üretimi ve 3 view rapor ucu.
3. **Statik Analiz ve Linter (`ruff`):**
   - `E`, `F`, `I`, `UP`, `B` kurallarıyla kaynak kod ve test kalitesi kontrolü.

## Çalıştırma Komutları
```bash
# Linter
ruff check src/ tests/

# Birim ve entegrasyon testleri (PostgreSQL bağlantısı ile)
DATABASE_URL=postgresql://yigit@127.0.0.1:5439/genotrack_test \
JWT_SECRET_KEY=test-secret-key-at-least-32-chars-long \
SEED_DEMO_PASSWORD=TestDemoPass123! \
pytest -v

# İdempotent SQL ve EXPLAIN ANALYZE doğrulaması
for f in src/db/0*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f "$f"; done
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f src/db/performance_queries.sql

# Ön yüz tip kontrolü ve Vite production build
cd src/frontend && npm ci && npm run typecheck && npm run build

# Docker Compose şema doğrulaması
docker compose config -q
```

## Test Sonuçları
Son Faz 4 doğrulama koşusu yerel PostgreSQL 16 (`127.0.0.1:5439`), Node/Vite ve Docker Compose üzerinde gerçekleştirilmiştir:

- **`ruff check src/ tests/`:** `All checks passed!` (0 hata, 0 uyarı).
- **`pytest -v`:** **19/19 PASSED** (`test_db_objects.py`: 6, `test_health_and_auth.py`: 8 [SPA fallback + `/api/*` 404 + `AUTO_INIT_DB` lifespan testi dahil], `test_donors_rbac.py`: 2, `test_samples_sequences.py`: 1, `test_variants_reports.py`: 2).
- **Ön Yüz (`npm run typecheck && npm run build`):** `tsc --noEmit` 0 hata; Vite üretim derlemesi başarılı.
- **Docker Compose & CI:** `docker compose config -q` yerel ortamda hatasız geçti; `.github/workflows/ci.yml` içinde `backend-lint-and-test`, `frontend-build` ve `docker-build` (canlı `docker compose up -d --build` ile `/health`, `/` SPA ve `/api/auth/login` duman testleri dahil) işleri yeşil geçmektedir.
- **Canlı Tarayıcı Uçtan Uca QA (`http://127.0.0.1:8000`):**
  - `/login` yönlendirmesi ve Locus Gate SVG marka işareti doğrulandı (0 konsol hatası).
  - `researcher` oturumu: `/health` (`Sistem çevrimiçi · VT bağlı`), 4 KPI kartı, `vw_lab_activity_dashboard` çubukları, `vw_failed_qc_samples`, `vw_variant_risk_report` ve `/donors` üzerinde `Salt okunur · VT maskeli` maskeli satırlar (`A**** Y****`, `Ç**** Ö****`) doğrulandı; yazma butonları gizli kaldı.
  - `lab_tech` oturumu: `/donors` açık görünümü, `/samples` üzerinde geçersiz DNA (`ATGX`) için canlı uyarı + `422 INVALID_DNA_SEQUENCE` banner'ı (girdi korundu), geçerli FASTA (`>qa_run\nGGCCAATT`) ile `201` atomik SP kaydı (`%50.00` GC), `sp_finalize_qc_review` ile `PASSED` geçişi, `/variants` `BRCA1` filtresi, `/labs` ve `/jobs` ekranları doğrulandı.
  - `375x812` mobil görünümde `#mobile-nav` çekmecesi ve yatay kaydırmalı tablolar doğrulandı; QA sonrası başlık/buton taşma ve `LoginPage` başlık güncellemeleri yapılıp `npm run build`, `ruff` ve `pytest` yeniden geçirildi.
- **SQL İdempotency (`01..07.sql` × 2 tur):** İki tur da `ON_ERROR_STOP=1` ile hatasız tamamlandı.
- **`performance_queries.sql` (`EXPLAIN ANALYZE`, `BEGIN ... ROLLBACK`):**
  - Q1 (`idx_variants_gene_chr_pos`): `2.450 ms` → `0.222 ms` (`580` → `70` shared buffers).
  - Q2 (`idx_samples_lab_collected`): `0.553 ms` → `0.074 ms` (`135` → `100` shared buffers, `Sort` elendi).
  - Q3 (`idx_sequences_qc_status`): `2.316 ms` → `0.037 ms` (`1539` → `22` shared buffers, `Sort` elendi).
  - `ROLLBACK` sonrası `samples` = `3`, `variants` = `3` (sıfır kalıntı).

## Bilinen Kısıtlar
- **Yerel Docker Daemon:** Geliştirme makinesinde Docker soketi aktif olmadığı için canlı konteyner çalıştırması yerel yerine GitHub Actions `ubuntu-latest` üzerinde (`docker-build` işi içinde `docker compose up -d --build` ile `/health`, `/` SPA ve `/api/auth/login` doğrulaması) yapılmaktadır.
- **DNA Trigram Seçiciliği:** `pg_trgm` GIN indeksi (`idx_sequences_raw_trgm`) 4 harfli DNA alfabesinde uzun dizilerde trigram doygunluğuna ulaşmaktadır; büyük genom aramalarında k-mer/ön-filtreleme gerekir (MVP kapsamı hafif sekanslarla sınırlıdır).
