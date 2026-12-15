import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Play } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../components/AppShell";
import { JobStatusBadge } from "../components/Badges";
import { EmptyState, ErrorBanner, PaginationBar, TableSkeleton } from "../components/Feedback";
import { Modal } from "../components/Modal";
import type { AnalysisJob, JobStatus, JobType, PaginationMeta, SequenceItem } from "../types/api";
import { formatDateTime } from "../utils/dna";

export function JobsPage() {
  const { token, canWrite } = useAuth();
  const [jobs, setJobs] = useState<AnalysisJob[]>([]);
  const [sequences, setSequences] = useState<SequenceItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 1,
  });
  const [statusFilter, setStatusFilter] = useState<JobStatus | "">("");
  const [typeFilter, setTypeFilter] = useState<JobType | "">("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [runOpen, setRunOpen] = useState(false);
  const [seqId, setSeqId] = useState("");
  const [jobType, setJobType] = useState<JobType>("MOTIF_SCAN");
  const [motif, setMotif] = useState("ATGCG");
  const [formError, setFormError] = useState<{ code?: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadJobs = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [jobsRes, seqRes] = await Promise.all([
        api.listAnalysisJobs(token, {
          status: statusFilter || undefined,
          job_type: typeFilter || undefined,
          page,
          page_size: 20,
        }),
        api.listSequences(token, { page_size: 100 }),
      ]);
      setJobs(jobsRes.data);
      setPagination(jobsRes.pagination);
      setSequences(seqRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Analiz işleri yüklenemedi");
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, typeFilter, page]);

  useEffect(() => {
    loadJobs();
  }, [loadJobs]);

  const handleRunJob = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setFormError(null);
    setSubmitting(true);
    try {
      await api.createAnalysisJob(token, {
        sequence_id: Number(seqId),
        job_type: jobType,
        motif: jobType === "MOTIF_SCAN" ? motif.trim() : null,
      });
      setRunOpen(false);
      await loadJobs();
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? { code: err.code, message: err.message }
          : { message: "Analiz işi çalıştırılamadı" },
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell title="Analiz işleri">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-medium leading-[1.2] text-ink-primary">
              Analiz işleri
            </h1>
            <p className="mt-1 text-[13px] text-ink-secondary">
              QC, GC hesaplama ve DNA motif taraması işlem geçmişi
            </p>
          </div>
          {canWrite ? (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                if (!seqId && sequences.length > 0) setSeqId(String(sequences[0].id));
                setRunOpen(true);
              }}
              className="btn-primary"
            >
              <Play size={15} strokeWidth={1.5} aria-hidden="true" />
              <span>Analiz çalıştır</span>
            </button>
          ) : null}
        </div>

        <section className="surface-card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
          <div>
            <label htmlFor="j-status" className="mb-1 block text-xs font-medium text-ink-secondary">
              Durum
            </label>
            <select
              id="j-status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as JobStatus | "");
                setPage(1);
              }}
              className="field-input"
            >
              <option value="">Tümü</option>
              <option value="PENDING">Beklemede</option>
              <option value="RUNNING">Çalışıyor</option>
              <option value="COMPLETED">Tamamlandı</option>
              <option value="FAILED">Başarısız</option>
            </select>
          </div>
          <div>
            <label htmlFor="j-type" className="mb-1 block text-xs font-medium text-ink-secondary">
              İş tipi
            </label>
            <select
              id="j-type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as JobType | "");
                setPage(1);
              }}
              className="field-input"
            >
              <option value="">Tümü</option>
              <option value="QC_AND_GC">QC ve GC</option>
              <option value="MOTIF_SCAN">Motif tarama</option>
              <option value="VARIANT_CALL">Varyant özeti</option>
            </select>
          </div>
        </section>

        {error ? <ErrorBanner message={error} onRetry={loadJobs} /> : null}

        <section className="surface-card overflow-hidden">
          {loading ? (
            <TableSkeleton rows={4} />
          ) : jobs.length === 0 ? (
            <EmptyState title="Analiz işi yok" description="Seçili filtrelere uygun iş kaydı bulunamadı" />
          ) : (
            <>
              <div role="region" tabIndex={0} aria-label="Analiz işleri tablosu" className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">Analiz işi denetim geçmişi</caption>
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-canvas text-xs font-medium text-ink-secondary">
                      <th scope="col" className="px-4 py-2.5">İş ID</th>
                      <th scope="col" className="px-4 py-2.5">Sekans</th>
                      <th scope="col" className="px-4 py-2.5">Tip</th>
                      <th scope="col" className="px-4 py-2.5">Durum</th>
                      <th scope="col" className="px-4 py-2.5">Sonuç özeti</th>
                      <th scope="col" className="px-4 py-2.5">Oluşturulma</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {jobs.map((job) => (
                      <tr key={job.id} className="hover:bg-canvas/70">
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">#{job.id}</td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">#{job.sequence_id}</td>
                        <td className="px-4 py-3">
                          <span className="locus-chip">{job.job_type}</span>
                        </td>
                        <td className="px-4 py-3">
                          <JobStatusBadge status={job.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-ink-secondary">
                          {job.result_summary ?? "—"}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-ink-muted">
                          {formatDateTime(job.created_at)}
                        </td>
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
        isOpen={runOpen}
        title="Yeni analiz işi çalıştır"
        onClose={() => setRunOpen(false)}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRunJob} className="space-y-4">
          {formError ? <ErrorBanner code={formError.code} message={formError.message} /> : null}
          <div>
            <label htmlFor="rj-seq" className="mb-1 block text-xs font-medium text-ink-primary">
              Sekans
            </label>
            <select
              id="rj-seq"
              required
              value={seqId}
              onChange={(e) => setSeqId(e.target.value)}
              className="field-input"
            >
              {sequences.map((s) => (
                <option key={s.id} value={s.id}>
                  #{s.id} — {s.fasta_header ?? `Örnek #${s.sample_id}`} ({s.sequence_length} bp)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="rj-type" className="mb-1 block text-xs font-medium text-ink-primary">
              Analiz tipi
            </label>
            <select
              id="rj-type"
              value={jobType}
              onChange={(e) => setJobType(e.target.value as JobType)}
              className="field-input"
            >
              <option value="MOTIF_SCAN">Motif tarama (MOTIF_SCAN)</option>
              <option value="QC_AND_GC">GC doğrulama (QC_AND_GC)</option>
              <option value="VARIANT_CALL">Varyant özeti (VARIANT_CALL)</option>
            </select>
          </div>
          {jobType === "MOTIF_SCAN" ? (
            <div>
              <label htmlFor="rj-motif" className="mb-1 block text-xs font-medium text-ink-primary">
                Aranacak DNA motifi
              </label>
              <input
                id="rj-motif"
                required
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                placeholder="ATGCG"
                className="field-input font-mono"
              />
            </div>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRunOpen(false)} className="btn-secondary">
              Vazgeç
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Çalıştırılıyor..." : "Çalıştır"}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
