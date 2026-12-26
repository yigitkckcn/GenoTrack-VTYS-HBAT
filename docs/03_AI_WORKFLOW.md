# Yapay Zeka Kullanım ve Hata Günlüğü — GenoTrack

## Kullanılan YZ Araçları
- **Google Antigravity (Ana Orkestrasyon & Kodlama Ortamı):** `AGENTS.md` proje kurallarını okuyarak tasarım planlama, paralel alt ajan yönetimi, PostgreSQL/FastAPI kod üretimi ve yerel test/lint doğrulamalarını yürüttü.
- **Özelleşmiş Alt Ajanlar (`.agents/` altındaki yetenekler ve roller):**
  - `database-reviewer`: 7 tablolu 3NF PostgreSQL şeması, 5 görünüm, 3 UDF, 2 saklı yordam ve Neon uyumlu `GRANT`/`REVOKE` tasarımını hazırladı.
  - `architect`: `psycopg` v3 + `SET LOCAL ROLE` akışı, REST API sözleşmesi, hata zarfı ve GitHub Actions CI yapısını tasarladı.
  - `a11y-architect`: Klinik/laboratuvar tasarım tokenları ve WCAG 2.2 AA uyumlu ön yüz spesifikasyonunu hazırladı.
- **Beceri Dosyaları ve Dış Tasarım Yetenekleri:** `.agents/skills/` (`planning-and-task-breakdown`, `api-and-interface-design`, `frontend-ui-engineering`, `architecture-decision-records`) ile Faz 3 ön yüzünde `heydamir/unslop` (CC BY 4.0) 9 adımlı arayüz tasarım rehberi ve `kaankiziltug/logo-design-skill` geometrik SVG marka tasarım disiplini kullanıldı.

## Başarılı Prompt Örnekleri

### Örnek 1: Bağlayıcı Kurallara Dayalı Paralel Tasarım İsteği
> **Prompt:** `AGENTS.md dosyasını oku; 7 çekirdek 3NF tablo, 5 view, 3 UDF, 2 stored procedure ve SUPERUSER gerektirmeyen 3 PostgreSQL rolünü idempotent SQL betikleri olarak tasarla. Researcher rolünün ham donors tablosuna SELECT erişimi olmadan vw_masked_donors okuyabilmesini PG15+ security_invoker semantiğiyle doğrula.`
- **Sonuç:** `01_schema.sql`..`06_roles.sql` mimarisi tek seferde bağımlılık sırasına uygun ve Neon-uyumlu biçimde tasarlandı; `vw_masked_donors` varsayılan `security_invoker = false` bırakılarak araştırmacı rolü `donors` tablosundan tamamen izole edildi.

### Örnek 2: Ödev ve VTYS Rubriklerinin Tek Planda Birleştirilmesi
> **Prompt:** `VTYS (6+ varlık, 3NF, 5+ kısıt, performans stratejisi, 2 SP, 5 View, 2 UDF, maskeleme/yetkilendirme) ve YZ Destekli Yazılım Geliştirme (SUBMISSION.json, docs/01..04, CI, /health, loglama) şartlarını birlikte karşılayacak şekilde Faz 1'i revize et.`
- **Sonuç:** `SUBMISSION.json`, `.github/workflows/ci.yml`, `README.md`, HTTP hata loglama katmanı ve 4 zorunlu `docs/` dokümanı iki dersin rubriklerini eksiksiz karşılayacak şekilde hizalandı.

### Örnek 3: PostgreSQL Saklı Yordamların `psycopg3` İle Test Edilmesi
> **Prompt:** `sp_register_sample_with_sequence ve sp_finalize_qc_review yordamları için pytest entegrasyon testleri yaz; geçersiz DNA'da 22023, mükerrer accession_code'da 23505, eksik sekansta P0002 ve researcher rolünde 42501 dönmesini gerçek PostgreSQL üzerinde doğrula.`
- **Sonuç:** `tests/test_db_objects.py` tüm hata yollarını ve veritabanı seviyesi RBAC engellerini gerçek PostgreSQL 16 örneğinde doğruladı.

## YZ Hataları ve İnsan Müdahalesi

### Vaka 1: `psycopg3` Örtük Transaction Bloğu Nedeniyle Şifre Senkronizasyonu Riski
- **Ne Oldu:** İlk üretilen `src/backend/main.py` lifespan bloğunda `conn.execute("SELECT to_regclass('public.users') ...")` sorgusu `with conn.transaction():` dışında çalıştırıldıktan hemen sonra `sync_demo_user_passwords(conn, ...)` çağrılmıştı.
- **Tespit:** `psycopg3` varsayılan olarak `autocommit=False` açtığı için ilk `SELECT` örtük bir transaction başlatır; içteki `with conn.transaction():` yalnızca bir `SAVEPOINT` açar ve havuza dönen bağlantı commit edilmediğinde güncellemeyi geri alabilir.
- **Müdahale:** İlk `to_regclass` sorgusu ayrı bir `with conn.transaction():` bloğu içine alındı; böylece her iki işlem de bağımsız ve kesin biçimde commit edildi.

### Vaka 2: Sentetik DNA Üreticisinin `pg_trgm` İndeksini Yanıltması (`performance_queries.sql`)
- **Ne Oldu:** İlk benchmark betiğinde tüm sekanslar tekrarlı `'ATCGATCGAT'` dizisiyle üretildiği için PostgreSQL planlayıcısı `idx_sequences_raw_trgm` GIN indeksini hiç seçmeyip `Seq Scan` kullandı.
- **Tespit:** `psql -f src/db/performance_queries.sql` çıktısı incelendiğinde Q3'ün hem önce hem sonra `Seq Scan` yaptığı görüldü. Ayrıca `md5`+`translate` ile yüksek entropili 512 bp DNA üretildiğinde dahi 4 harfli DNA alfabesinde yalnızca $4^3=64$ olası trigram olduğu için uzun DNA dizilerinde `pg_trgm`'nin neredeyse her satırı aday gösterdiği ölçüldü (`Rows Removed by Index Recheck: 9933`).
- **Müdahale:** Benchmark betiğine `idx_sequences_qc_status` için Q3 (`2.316 ms` → `0.037 ms`) eklendi; Q4 olarak korunan `idx_sequences_raw_trgm` çıktısı ve 4-baz trigram doygunluğu sınırı mimari raporda dürüstçe belgelendi.

### Vaka 3: FastAPI `Depends(...)` Varsayılanlarının Ruff `B008` Kuralına Takılması
- **Ne Oldu:** YZ tarafından ilk üretilen `auth.py`, `db.py` ve `routers/auth.py` dosyalarında FastAPI bağımlılıkları `param = Depends(...)` şeklinde yazıldığı için `ruff check` çalıştırıldığında 5 adet `B008` uyarısı oluştu.
- **Müdahale:** Ruff kuralını susturmak yerine Python 3.12 standart `Annotated[Tip, Depends(...)]` kalıbına geçilerek tüm lint kontrolleri sıfır istisna ile geçirildi.

### Vaka 4: Pydantic v2 `ValueError` Serileştirme Hatası ve CI Paralel İş Ayarlaması
- **Ne Oldu:** Faz 2'de DNA ve lokus doğrulayıcıları `ValueError` fırlattığında FastAPI'nin `RequestValidationError` içindeki `ctx['error']` nesnesi `JSONResponse` tarafından serileştirilemeyerek `500 TypeError` üretti; ayrıca Faz 3'te eklenen SPA fallback testinin `frontend-build` paralel CI işinden bağımsız geçebilmesi gerekiyordu.
- **Müdahale:** `errors.py` içinde `jsonable_encoder(errors, custom_encoder={Exception: str})` uygulanarak `422 INVALID_DNA_SEQUENCE` zarfı düzeltildi; `test_spa_fallback_and_api_404_guard` testi `tmp_path` ile izole edilerek `backend-lint-and-test` CI işinin `dist/` olmadan da geçmesi sağlandı.
