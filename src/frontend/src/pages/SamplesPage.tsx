import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckSquare, Plus, Trash2 } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../components/AppShell";
import { QcStatusBadge } from "../components/Badges";
import { BaseCompositionBar } from "../components/BaseCompositionBar";
import { EmptyState, ErrorBanner, PaginationBar, TableSkeleton } from "../components/Feedback";
import { Modal } from "../components/Modal";
import type {
  Donor,
  FinalQcStatus,
  Lab,
  PaginationMeta,
  QcStatus,
  SampleSummary,
  SampleType,
} from "../types/api";
import { formatDateTime } from "../utils/dna";

export function SamplesPage() {
  const { token, canWrite, isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [samples, setSamples] = useState<SampleSummary[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 1,
  });
  const [labs, setLabs] = useState<Lab[]>([]);
  const [donors, setDonors] = useState<Donor[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters backed by URL searchParams
  const q = searchParams.get("q") ?? "";
  const qcStatus = (searchParams.get("qc_status") as QcStatus | "") ?? "";
  const labId = searchParams.get("lab_id") ?? "";
  const page = Number(searchParams.get("page") ?? "1") || 1;

  // Register modal state
  const [registerOpen, setRegisterOpen] = useState(false);
  const [accessionCode, setAccessionCode] = useState("");
  const [formLabId, setFormLabId] = useState("");
  const [formDonorId, setFormDonorId] = useState("");
  const [sampleType, setSampleType] = useState<SampleType>("BLOOD");
  const [rawSequence, setRawSequence] = useState("");
  const [notes, setNotes] = useState("");
  const [regError, setRegError] = useState<{ code?: string; message: string } | null>(null);
  const [regSubmitting, setRegSubmitting] = useState(false);

  // QC review modal state
  const [qcTarget, setQcTarget] = useState<SampleSummary | null>(null);
  const [qcDecision, setQcDecision] = useState<FinalQcStatus>("PASSED");
  const [qcNotes, setQcNotes] = useState("");
  const [qcError, setQcError] = useState<string | null>(null);
  const [qcSubmitting, setQcSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [samplesRes, labsRes, donorsRes] = await Promise.all([
        api.listSamples(token, {
          q: q || undefined,
          qc_status: qcStatus || undefined,
          lab_id: labId ? Number(labId) : undefined,
          page,
          page_size: 20,
        }),
        api.listLabs(token, { page_size: 100 }),
        api.listDonors(token, { page_size: 100 }),
      ]);
      setSamples(samplesRes.data);
      setPagination(samplesRes.pagination);
      setLabs(labsRes.data);
      setDonors(donorsRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Örnekler yüklenemedi");
    } finally {
      setLoading(false);
    }
  }, [token, q, qcStatus, labId, page]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.set("page", "1");
    setSearchParams(next);
  };

  const openRegisterModal = () => {
    setRegError(null);
    if (!formLabId && labs.length > 0) setFormLabId(String(labs[0].id));
    if (!formDonorId && donors.length > 0) setFormDonorId(String(donors[0].id));
    setRegisterOpen(true);
  };

  const handleRegister = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setRegError(null);
    setRegSubmitting(true);
    try {
      await api.registerSampleWithSequence(token, {
        accession_code: accessionCode.trim(),
        lab_id: Number(formLabId),
        donor_id: Number(formDonorId),
        sample_type: sampleType,
        raw_sequence: rawSequence,
        notes: notes.trim() || null,
      });
      setRegisterOpen(false);
      setAccessionCode("");
      setRawSequence("");
      setNotes("");
      await loadData();
    } catch (err) {
      if (err instanceof ApiError) {
        const msg =
          err.status === 409
            ? "Bu accession kodu zaten kayıtlı (409 Çakışma)"
            : err.status === 422
              ? "Geçersiz DNA dizisi: yalnızca A, T, C, G, N bazları kullanılabilir (422)"
              : err.message;
        setRegError({ code: err.code, message: msg });
      } else {
        setRegError({ message: "Kayıt tamamlanamadı" });
      }
    } finally {
      setRegSubmitting(false);
    }
  };

  const handleFinalizeQc = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || !qcTarget?.sequence_id) return;
    setQcError(null);
    setQcSubmitting(true);
    try {
      await api.finalizeQc(token, qcTarget.sequence_id, {
        qc_status: qcDecision,
        qc_notes: qcNotes.trim() || null,
      });
      setQcTarget(null);
      setQcNotes("");
      await loadData();
    } catch (err) {
      setQcError(err instanceof ApiError ? err.message : "QC güncellenemedi");
    } finally {
      setQcSubmitting(false);
    }
  };

  const handleDeleteSample = async (sample: SampleSummary) => {
    if (!token) return;
    setError(null);
    try {
      await api.deleteSample(token, sample.sample_id);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Örnek silinemedi");
    }
  };

  return (
    <AppShell title="Örnekler ve diziler">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-medium leading-[1.2] text-ink-primary">
              Örnekler ve DNA dizileri
            </h1>
            <p className="mt-1 text-[13px] text-ink-secondary">
              Atomik örnek + sekans kaydı (sp_register_sample_with_sequence) ve QC incelemesi
            </p>
          </div>
          {canWrite ? (
            <button type="button" onClick={openRegisterModal} className="btn-primary">
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Örnek ve dizi kaydet</span>
            </button>
          ) : null}
        </div>

        {/* Filter bar */}
        <section aria-label="Örnek filtreleri" className="surface-card grid grid-cols-1 gap-3 p-4 md:grid-cols-3">
          <div>
            <label htmlFor="filter-sample-q" className="mb-1 block text-xs font-medium text-ink-secondary">
              Accession ara
            </label>
            <input
              id="filter-sample-q"
              type="search"
              value={q}
              onChange={(e) => updateFilter("q", e.target.value)}
              placeholder="Örn. GT-2026"
              className="field-input"
            />
          </div>
          <div>
            <label htmlFor="filter-qc" className="mb-1 block text-xs font-medium text-ink-secondary">
              QC durumu
            </label>
            <select
              id="filter-qc"
              value={qcStatus}
              onChange={(e) => updateFilter("qc_status", e.target.value)}
              className="field-input"
            >
              <option value="">Tümü</option>
              <option value="PENDING">Beklemede</option>
              <option value="PASSED">Geçti</option>
              <option value="FAILED">Kaldı</option>
            </select>
          </div>
          <div>
            <label htmlFor="filter-lab" className="mb-1 block text-xs font-medium text-ink-secondary">
              Laboratuvar
            </label>
            <select
              id="filter-lab"
              value={labId}
              onChange={(e) => updateFilter("lab_id", e.target.value)}
              className="field-input"
            >
              <option value="">Tümü</option>
              {labs.map((lab) => (
                <option key={lab.id} value={lab.id}>
                  {lab.code} — {lab.name}
                </option>
              ))}
            </select>
          </div>
        </section>

        {error ? <ErrorBanner message={error} onRetry={loadData} /> : null}

        <section className="surface-card overflow-hidden">
          {loading ? (
            <TableSkeleton rows={5} />
          ) : samples.length === 0 ? (
            <EmptyState
              title="Eşleşen örnek bulunamadı"
              description="Filtreleri temizleyebilir veya yetkiliyseniz yeni bir örnek kaydedebilirsiniz"
              actionLabel={q || qcStatus || labId ? "Filtreleri temizle" : undefined}
              onAction={() => setSearchParams(new URLSearchParams())}
            />
          ) : (
            <>
              <div role="region" tabIndex={0} aria-label="Örnekler tablosu" className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">Örnek ve DNA dizisi özet tablosu</caption>
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-canvas text-xs font-medium text-ink-secondary">
                      <th scope="col" className="px-4 py-2.5">Accession</th>
                      <th scope="col" className="px-4 py-2.5">Laboratuvar</th>
                      <th scope="col" className="px-4 py-2.5">Donör (maskeli)</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Uzunluk</th>
                      <th scope="col" className="px-4 py-2.5 text-right">GC%</th>
                      <th scope="col" className="px-4 py-2.5">QC durumu</th>
                      <th scope="col" className="px-4 py-2.5">Tarih</th>
                      {(canWrite || isAdmin) ? (
                        <th scope="col" className="px-4 py-2.5 text-right">İşlemler</th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {samples.map((row) => (
                      <tr key={`${row.sample_id}-${row.sequence_id ?? "none"}`} className="hover:bg-canvas/70">
                        <td className="px-4 py-3">
                          <span className="locus-chip">{row.accession_code}</span>
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-secondary">{row.lab_name}</td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-primary">
                          {row.masked_donor_name}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {row.sequence_length !== null ? `${row.sequence_length} bp` : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {row.gc_content !== null ? `%${row.gc_content.toFixed(2)}` : "—"}
                        </td>
                        <td className="px-4 py-3">
                          <QcStatusBadge status={row.qc_status} />
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-ink-muted">
                          {formatDateTime(row.collected_at)}
                        </td>
                        {(canWrite || isAdmin) ? (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-2">
                              {canWrite && row.sequence_id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setQcTarget(row);
                                    setQcDecision("PASSED");
                                    setQcNotes("");
                                    setQcError(null);
                                  }}
                                  className="btn-secondary min-h-[28px] px-2.5 text-xs"
                                >
                                  <CheckSquare size={13} strokeWidth={1.5} aria-hidden="true" />
                                  <span>QC tamamla</span>
                                </button>
                              ) : null}
                              {isAdmin ? (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSample(row)}
                                  aria-label={`${row.accession_code} örneğini sil`}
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
              <PaginationBar pagination={pagination} onPageChange={(p) => updateFilter("page", String(p))} />
            </>
          )}
        </section>
      </div>

      {/* Atomic Sample + Sequence Registration Modal */}
      <Modal
        isOpen={registerOpen}
        title="Örnek ve DNA dizisi kaydet"
        onClose={() => setRegisterOpen(false)}
      >
        <form onSubmit={handleRegister} className="space-y-4">
          {regError ? <ErrorBanner code={regError.code} message={regError.message} /> : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-accession" className="mb-1 block text-xs font-medium text-ink-primary">
                Accession kodu
              </label>
              <input
                id="reg-accession"
                required
                value={accessionCode}
                onChange={(e) => setAccessionCode(e.target.value)}
                placeholder="GT-2026-101"
                aria-invalid={regError?.code === "CONFLICT"}
                className="field-input font-mono"
              />
            </div>

            <div>
              <label htmlFor="reg-type" className="mb-1 block text-xs font-medium text-ink-primary">
                Örnek tipi
              </label>
              <select
                id="reg-type"
                value={sampleType}
                onChange={(e) => setSampleType(e.target.value as SampleType)}
                className="field-input"
              >
                <option value="BLOOD">Kan (BLOOD)</option>
                <option value="SALIVA">Tükürük (SALIVA)</option>
                <option value="TISSUE">Doku (TISSUE)</option>
                <option value="SWAB">Sürüntü (SWAB)</option>
                <option value="DNA_EXTRACT">DNA özütü (DNA_EXTRACT)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="reg-lab" className="mb-1 block text-xs font-medium text-ink-primary">
                Laboratuvar
              </label>
              <select
                id="reg-lab"
                required
                value={formLabId}
                onChange={(e) => setFormLabId(e.target.value)}
                className="field-input"
              >
                {labs.map((lab) => (
                  <option key={lab.id} value={lab.id}>
                    {lab.code} — {lab.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="reg-donor" className="mb-1 block text-xs font-medium text-ink-primary">
                Donör
              </label>
              <select
                id="reg-donor"
                required
                value={formDonorId}
                onChange={(e) => setFormDonorId(e.target.value)}
                className="field-input"
              >
                {donors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.external_code} — {d.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="reg-seq" className="mb-1 block text-xs font-medium text-ink-primary">
              DNA dizisi (FASTA veya ham A/T/C/G/N)
            </label>
            <textarea
              id="reg-seq"
              required
              rows={4}
              value={rawSequence}
              onChange={(e) => setRawSequence(e.target.value)}
              placeholder={">ornek_brca1\nATGCGATGCGCTAGCGATCG"}
              aria-invalid={regError?.code === "INVALID_DNA_SEQUENCE"}
              className="field-input font-mono text-xs"
            />
          </div>

          <BaseCompositionBar rawSequence={rawSequence} />

          <div>
            <label htmlFor="reg-notes" className="mb-1 block text-xs font-medium text-ink-primary">
              Notlar (isteğe bağlı)
            </label>
            <input
              id="reg-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="field-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRegisterOpen(false)} className="btn-secondary">
              Vazgeç
            </button>
            <button type="submit" disabled={regSubmitting} className="btn-primary">
              {regSubmitting ? "Kaydediliyor..." : "Kaydet"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Finalize QC Modal */}
      <Modal
        isOpen={Boolean(qcTarget)}
        title={`QC incelemesini tamamla (${qcTarget?.accession_code ?? ""})`}
        onClose={() => setQcTarget(null)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleFinalizeQc} className="space-y-4">
          {qcError ? <ErrorBanner message={qcError} /> : null}

          <div>
            <label htmlFor="qc-decision" className="mb-1 block text-xs font-medium text-ink-primary">
              Sonuç durumu
            </label>
            <select
              id="qc-decision"
              value={qcDecision}
              onChange={(e) => setQcDecision(e.target.value as FinalQcStatus)}
              className="field-input"
            >
              <option value="PASSED">Geçti (PASSED)</option>
              <option value="FAILED">Kaldı (FAILED)</option>
            </select>
          </div>

          <div>
            <label htmlFor="qc-notes" className="mb-1 block text-xs font-medium text-ink-primary">
              İnceleme notu
            </label>
            <textarea
              id="qc-notes"
              rows={3}
              value={qcNotes}
              onChange={(e) => setQcNotes(e.target.value)}
              placeholder="Kalite kontrol değerlendirme özeti"
              className="field-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setQcTarget(null)} className="btn-secondary">
              Vazgeç
            </button>
            <button type="submit" disabled={qcSubmitting} className="btn-primary">
              {qcSubmitting ? "Güncelleniyor..." : "QC onayını kaydet"}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
