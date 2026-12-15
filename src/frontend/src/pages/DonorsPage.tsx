import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../components/AppShell";
import { MaskedBadge } from "../components/Badges";
import { EmptyState, ErrorBanner, PaginationBar, TableSkeleton } from "../components/Feedback";
import { Modal } from "../components/Modal";
import type { BiologicalSex, Donor, PaginationMeta } from "../types/api";
import { formatDateTime } from "../utils/dna";

export function DonorsPage() {
  const { user, token, canWrite, isAdmin } = useAuth();
  const isResearcher = user?.role === "researcher";

  const [donors, setDonors] = useState<Donor[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 1,
  });
  const [q, setQ] = useState("");
  const [maskedPreview, setMaskedPreview] = useState(false);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create/Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Donor | null>(null);
  const [extCode, setExtCode] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [sex, setSex] = useState<BiologicalSex>("UNKNOWN");
  const [consent, setConsent] = useState(true);
  const [formError, setFormError] = useState<{ code?: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadDonors = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listDonors(token, {
        q: q || undefined,
        masked: isResearcher ? true : maskedPreview,
        page,
        page_size: 20,
      });
      setDonors(res.data);
      setPagination(res.pagination);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Donörler yüklenemedi");
    } finally {
      setLoading(false);
    }
  }, [token, q, isResearcher, maskedPreview, page]);

  useEffect(() => {
    loadDonors();
  }, [loadDonors]);

  const openCreate = () => {
    setEditing(null);
    setExtCode("");
    setFullName("");
    setEmail("");
    setBirthYear("");
    setSex("UNKNOWN");
    setConsent(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (d: Donor) => {
    setEditing(d);
    setExtCode(d.external_code);
    setFullName(d.full_name);
    setEmail(d.email ?? "");
    setBirthYear(d.birth_year ? String(d.birth_year) : "");
    setSex(d.biological_sex);
    setConsent(d.consent_status);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setFormError(null);
    setSubmitting(true);
    try {
      if (editing) {
        await api.updateDonor(token, editing.id, {
          full_name: fullName.trim(),
          email: email.trim() || null,
          birth_year: birthYear ? Number(birthYear) : null,
          biological_sex: sex,
          consent_status: consent,
        });
      } else {
        await api.createDonor(token, {
          external_code: extCode.trim(),
          full_name: fullName.trim(),
          email: email.trim() || null,
          birth_year: birthYear ? Number(birthYear) : null,
          biological_sex: sex,
          consent_status: consent,
        });
      }
      setModalOpen(false);
      await loadDonors();
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? { code: err.code, message: err.message }
          : { message: "Donör kaydedilemedi" },
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (d: Donor) => {
    if (!token) return;
    setError(null);
    try {
      await api.deleteDonor(token, d.id);
      await loadDonors();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError("Bu donöre bağlı biyolojik örnek bulunduğu için silinemez (409 ON DELETE RESTRICT)");
      } else {
        setError(err instanceof ApiError ? err.message : "Donör silinemedi");
      }
    }
  };

  return (
    <AppShell title="Donörler">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-medium leading-[1.2] text-ink-primary">Donörler</h1>
            <p className="mt-1 text-[13px] text-ink-secondary">
              PostgreSQL rol politikası ve fn_mask_sensitive_text ile hassas veri koruması
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isResearcher ? (
              <MaskedBadge />
            ) : (
              <>
                <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] px-2.5 py-1 text-xs font-medium text-[var(--status-pass-fg)]">
                  <ShieldCheck size={13} strokeWidth={1.5} aria-hidden="true" />
                  <span>Tam yetkili görünüm (donors)</span>
                </span>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-secondary">
                  <input
                    type="checkbox"
                    checked={maskedPreview}
                    onChange={(e) => {
                      setMaskedPreview(e.target.checked);
                      setPage(1);
                    }}
                    className="h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>Maskeli görünümü önizle</span>
                </label>
                {canWrite ? (
                  <button type="button" onClick={openCreate} className="btn-primary">
                    <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
                    <span>Yeni donör</span>
                  </button>
                ) : null}
              </>
            )}
          </div>
        </div>

        <section className="surface-card p-4">
          <label htmlFor="donor-search" className="mb-1 block text-xs font-medium text-ink-secondary">
            Kod veya ad ara
          </label>
          <input
            id="donor-search"
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="DNR-1001"
            className="field-input max-w-sm"
          />
        </section>

        {error ? <ErrorBanner message={error} onRetry={loadDonors} /> : null}

        <section className="surface-card overflow-hidden">
          {loading ? (
            <TableSkeleton rows={4} />
          ) : donors.length === 0 ? (
            <EmptyState title="Donör bulunamadı" description="Aramanızla eşleşen donör kaydı yok" />
          ) : (
            <>
              <div role="region" tabIndex={0} aria-label="Donörler tablosu" className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">Donör listesi ve maskeleme durumu</caption>
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-canvas text-xs font-medium text-ink-secondary">
                      <th scope="col" className="px-4 py-2.5">Donör kodu</th>
                      <th scope="col" className="px-4 py-2.5">Ad soyad</th>
                      <th scope="col" className="px-4 py-2.5">E-posta</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Doğum yılı</th>
                      <th scope="col" className="px-4 py-2.5">Onam</th>
                      <th scope="col" className="px-4 py-2.5">Kayıt tarihi</th>
                      {canWrite ? <th scope="col" className="px-4 py-2.5 text-right">İşlemler</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {donors.map((d) => (
                      <tr key={d.id} className="hover:bg-canvas/70">
                        <td className="px-4 py-3">
                          <span className="locus-chip">{d.external_code}</span>
                        </td>
                        <td className="px-4 py-3 font-medium text-ink-primary">
                          <span className={d.is_masked ? "font-mono" : ""}>{d.full_name}</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-secondary">
                          {d.email ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {d.birth_year ?? "—"}
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-secondary">
                          {d.consent_status ? "Onaylı" : "Beklemede"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-ink-muted">
                          {formatDateTime(d.created_at)}
                        </td>
                        {canWrite ? (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                disabled={d.is_masked}
                                onClick={() => openEdit(d)}
                                aria-label={`${d.external_code} donörünü düzenle`}
                                className="btn-secondary min-h-[28px] px-2 text-xs disabled:opacity-40"
                              >
                                <Pencil size={13} strokeWidth={1.5} aria-hidden="true" />
                              </button>
                              {isAdmin ? (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(d)}
                                  aria-label={`${d.external_code} donörünü sil`}
                                  className="btn-secondary min-h-[28px] px-2 text-xs text-[var(--status-fail-fg)]"
                                >
                                  <Trash2 size={13} strokeWidth={1.5} aria-hidden="true" />
                                </button>
                              ) : null}
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar pagination={pagination} onPageChange={setPage} />
            </>
          )}
        </section>
      </div>

      <Modal
        isOpen={modalOpen}
        title={editing ? `Donörü düzenle (${editing.external_code})` : "Yeni donör ekle"}
        onClose={() => setModalOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError ? <ErrorBanner code={formError.code} message={formError.message} /> : null}

          {!editing ? (
            <div>
              <label htmlFor="dn-code" className="mb-1 block text-xs font-medium text-ink-primary">
                Donör kodu
              </label>
              <input
                id="dn-code"
                required
                value={extCode}
                onChange={(e) => setExtCode(e.target.value)}
                placeholder="DNR-1010"
                className="field-input font-mono"
              />
            </div>
          ) : null}

          <div>
            <label htmlFor="dn-name" className="mb-1 block text-xs font-medium text-ink-primary">
              Ad soyad
            </label>
            <input
              id="dn-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="field-input"
            />
          </div>

          <div>
            <label htmlFor="dn-email" className="mb-1 block text-xs font-medium text-ink-primary">
              E-posta (isteğe bağlı)
            </label>
            <input
              id="dn-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="field-input"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="dn-year" className="mb-1 block text-xs font-medium text-ink-primary">
                Doğum yılı
              </label>
              <input
                id="dn-year"
                type="number"
                min={1900}
                max={2100}
                value={birthYear}
                onChange={(e) => setBirthYear(e.target.value)}
                className="field-input font-mono"
              />
            </div>
            <div>
              <label htmlFor="dn-sex" className="mb-1 block text-xs font-medium text-ink-primary">
                Biyolojik cinsiyet
              </label>
              <select
                id="dn-sex"
                value={sex}
                onChange={(e) => setSex(e.target.value as BiologicalSex)}
                className="field-input"
              >
                <option value="UNKNOWN">Bilinmiyor</option>
                <option value="FEMALE">Kadın</option>
                <option value="MALE">Erkek</option>
                <option value="OTHER">Diğer</option>
              </select>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink-primary">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            <span>Aydınlatılmış onam alındı</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Vazgeç
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Kaydediliyor..." : "Kaydet"}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
