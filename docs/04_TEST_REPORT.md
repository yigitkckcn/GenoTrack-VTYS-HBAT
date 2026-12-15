# Test ve Kalite Güvencesi Raporu — GenoTrack

## Test Stratejisi
Faz 1 kapsamında testler iki katmanda kurgulanmıştır:

1. **Veritabanı ve SQL Nesne Doğrulaması (`tests/test_db_objects.py` + `psql`):**
   - `src/db/01..07.sql` betiklerinin art arda iki kez hatasız çalışması (idempotency).
   - 7 çekirdek tablo, 5 view, 3 UDF, 2 stored procedure ve 3 PostgreSQL rolünün varlık kontrolü.
   - `fn_is_valid_dna`, `fn_calculate_gc_content` (`N` hariç payda, tümü `N` -> `0.00`, geçersiz baz -> `22023`) ve `fn_mask_sensitive_text` (Türkçe Unicode `Çağrı Öztürk`, tek karakter, e-posta, `NULL`) uç durum testleri.
   - `sp_register_sample_with_sequence` ve `sp_finalize_qc_review` atomik iş akışları ile `23505` (mükerrer `accession_code`), `22023` (geçersiz DNA / geçersiz QC durumu) ve `P0002` (olmayan sekans) hata kodları.
   - `SET LOCAL ROLE` ile doğrudan veritabanı RBAC testleri (`genotrack_researcher` için `donors` ve `users` üzerinde `42501 InsufficientPrivilege`, `vw_masked_donors` üzerinde başarılı maskeli okuma; `genotrack_lab_tech` için `users.password_hash` erişim engeli).
2. **FastAPI Sağlık, Kimlik Doğrulama ve Hata Zarfı Testleri (`tests/test_health_and_auth.py`):**
   - `GET /health` → `200 OK` ve `{"status": "ok", "database": "connected"}`.
   - 3 rol (`admin`, `lab_tech`, `researcher`) için başarılı `POST /api/auth/login`, hatalı parola/kullanıcı için `401` standart hata zarfı, `GET /api/auth/me` token doğrulaması.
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
```

## Test Sonuçları
Son Faz 1 doğrulama koşusu yerel PostgreSQL 16 (`127.0.0.1:5439`) üzerinde gerçekleştirilmiştir:

- **`ruff check src/ tests/`:** `All checks passed!` (0 hata, 0 uyarı).
- **`pytest -v`:** **12/12 PASSED** (`test_db_objects.py`: 6 test, `test_health_and_auth.py`: 6 parametrik/birim test).
- **SQL İdempotency (`01..07.sql` × 2 tur):** İki tur da `ON_ERROR_STOP=1` ile hatasız tamamlandı.
- **`performance_queries.sql` (`EXPLAIN ANALYZE`, `BEGIN ... ROLLBACK`):**
  - Q1 (`idx_variants_gene_chr_pos`): `2.450 ms` → `0.222 ms` (`580` → `70` shared buffers).
  - Q2 (`idx_samples_lab_collected`): `0.553 ms` → `0.074 ms` (`135` → `100` shared buffers, `Sort` elendi).
  - Q3 (`idx_sequences_qc_status`): `2.316 ms` → `0.037 ms` (`1539` → `22` shared buffers, `Sort` elendi).
  - `ROLLBACK` sonrası `samples` = `3`, `variants` = `3` (sıfır kalıntı).

## Bilinen Kısıtlar
- **Faz Kapsamı:** Şu ana kadar yalnızca Faz 1 (`/health` ve `/api/auth/*`) API uç noktaları uygulanmıştır; Faz 2 CRUD/SP/rapor uç noktaları, Faz 3 React ön yüzü ve Faz 4 `Dockerfile`/`docker-compose.yml` henüz yazılmamıştır.
- **Yerel Docker Daemon:** Geliştirme makinesinde Docker soketi aktif olmadığı için yerel testler Homebrew PostgreSQL 16 üzerinden yürütülmüştür; CI ortamında ise `.github/workflows/ci.yml` içinde `postgres:16-alpine` servis konteyneri tanımlıdır.
- **DNA Trigram Seçiciliği:** `pg_trgm` GIN indeksi (`idx_sequences_raw_trgm`) 4 harfli DNA alfabesinde uzun dizilerde trigram doygunluğuna ulaşmaktadır; büyük genom aramalarında k-mer/ön-filtreleme gerekir (MVP kapsamı hafif sekanslarla sınırlıdır).
