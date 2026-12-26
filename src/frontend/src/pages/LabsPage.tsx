import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../components/AppShell";
import { EmptyState, ErrorBanner, PaginationBar, TableSkeleton } from "../components/Feedback";
import { Modal } from "../components/Modal";
import type { Lab, PaginationMeta } from "../types/api";

export function LabsPage() {
  const { token, isAdmin } = useAuth();
  const [labs, setLabs] = useState<Lab[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 1,
  });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [city, setCity] = useState("");
  const [formError, setFormError] = useState<{ code?: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadLabs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listLabs(token, { q: q || undefined, page, page_size: 20 });
      setLabs(res.data);
      setPagination(res.pagination);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Laboratuvarlar yüklenemedi");
    } finally {
      setLoading(false);
    }
  }, [token, q, page]);

  useEffect(() => {
    loadLabs();
  }, [loadLabs]);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setFormError(null);
    setSubmitting(true);
    try {
      await api.createLab(token, {
        code: code.trim(),
        name: name.trim(),
        institution: institution.trim(),
        city: city.trim(),
      });
      setCreateOpen(false);
      setCode("");
      setName("");
      setInstitution("");
      setCity("");
      await loadLabs();
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? { code: err.code, message: err.message }
          : { message: "Laboratuvar eklenemedi" },
      );
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (lab: Lab) => {
    if (!token || !isAdmin) return;
    try {
      await api.updateLab(token, lab.id, { is_active: !lab.is_active });
      await loadLabs();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Durum güncellenemedi");
    }
  };

  return (
    <AppShell title="Laboratuvarlar">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-medium leading-[1.2] text-ink-primary">
              Laboratuvarlar
            </h1>
            <p className="mt-1 text-[13px] text-ink-secondary">
              Kayıtlı araştırma ve klinik tanı merkezleri (yazma işlemleri yalnızca Yönetici rolündedir)
            </p>
          </div>
          {isAdmin ? (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setCreateOpen(true);
              }}
              className="btn-primary"
            >
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Yeni laboratuvar</span>
            </button>
          ) : null}
        </div>

        <section className="surface-card p-4">
          <label htmlFor="lab-search" className="mb-1 block text-xs font-medium text-ink-secondary">
            Kod, ad veya şehir ara
          </label>
          <input
            id="lab-search"
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Ankara"
            className="field-input max-w-sm"
          />
        </section>

        {error ? <ErrorBanner message={error} onRetry={loadLabs} /> : null}

        <section className="surface-card overflow-hidden">
          {loading ? (
            <TableSkeleton rows={3} />
          ) : labs.length === 0 ? (
            <EmptyState title="Laboratuvar bulunamadı" description="Aramanıza uygun kayıt yok" />
          ) : (
            <>
              <div role="region" tabIndex={0} aria-label="Laboratuvarlar tablosu" className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">Kayıtlı laboratuvarlar</caption>
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-canvas text-xs font-medium text-ink-secondary">
                      <th scope="col" className="px-4 py-2.5">Kod</th>
                      <th scope="col" className="px-4 py-2.5">Laboratuvar adı</th>
                      <th scope="col" className="px-4 py-2.5">Kurum</th>
                      <th scope="col" className="px-4 py-2.5">Şehir</th>
                      <th scope="col" className="px-4 py-2.5">Durum</th>
                      {isAdmin ? <th scope="col" className="px-4 py-2.5 text-right">İşlem</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {labs.map((lab) => (
                      <tr key={lab.id} className="hover:bg-canvas/70">
                        <td className="px-4 py-3">
                          <span className="locus-chip">{lab.code}</span>
                        </td>
                        <td className="px-4 py-3 font-medium text-ink-primary">{lab.name}</td>
                        <td className="px-4 py-3 text-ink-secondary">{lab.institution}</td>
                        <td className="px-4 py-3 text-ink-secondary">{lab.city}</td>
                        <td className="px-4 py-3 text-xs">
                          <span
                            className={
                              lab.is_active ? "text-[var(--status-pass-fg)]" : "text-ink-muted"
                            }
                          >
                            {lab.is_active ? "Aktif" : "Pasif"}
                          </span>
                        </td>
                        {isAdmin ? (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => toggleActive(lab)}
                              className="btn-secondary min-h-[28px] px-2.5 text-xs"
                            >
                              {lab.is_active ? "Pasifleştir" : "Aktifleştir"}
                            </button>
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
        isOpen={createOpen}
        title="Yeni laboratuvar ekle"
        onClose={() => setCreateOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError ? <ErrorBanner code={formError.code} message={formError.message} /> : null}
          <div>
            <label htmlFor="nl-code" className="mb-1 block text-xs font-medium text-ink-primary">
              Laboratuvar kodu
            </label>
            <input
              id="nl-code"
              required
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="LAB-ANK-02"
              className="field-input font-mono"
            />
          </div>
          <div>
            <label htmlFor="nl-name" className="mb-1 block text-xs font-medium text-ink-primary">
              Laboratuvar adı
            </label>
            <input
              id="nl-name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="nl-inst" className="mb-1 block text-xs font-medium text-ink-primary">
              Kurum
            </label>
            <input
              id="nl-inst"
              required
              value={institution}
              onChange={(e) => setInstitution(e.target.value)}
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="nl-city" className="mb-1 block text-xs font-medium text-ink-primary">
              Şehir
            </label>
            <input
              id="nl-city"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="field-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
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
