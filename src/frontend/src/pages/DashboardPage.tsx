import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../components/AppShell";
import { QcStatusBadge } from "../components/Badges";
import { EmptyState, ErrorBanner, TableSkeleton } from "../components/Feedback";
import type {
  FailedQcSampleRow,
  LabActivityReportRow,
  VariantRiskReportRow,
} from "../types/api";
import { formatDateTime } from "../utils/dna";

export function DashboardPage() {
  const { token } = useAuth();
  const [labs, setLabs] = useState<LabActivityReportRow[]>([]);
  const [risks, setRisks] = useState<VariantRiskReportRow[]>([]);
  const [failedQc, setFailedQc] = useState<FailedQcSampleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [labRows, riskRows, failedRows] = await Promise.all([
        api.reportLabActivity(token),
        api.reportVariantRisk(token),
        api.reportFailedQc(token),
      ]);
      setLabs(labRows);
      setRisks(riskRows);
      setFailedQc(failedRows);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Rapor verileri yüklenemedi");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const totals = labs.reduce(
    (acc, row) => ({
      samples: acc.samples + row.total_samples,
      passed: acc.passed + row.passed_qc_count,
      failed: acc.failed + row.failed_qc_count,
      jobs: acc.jobs + row.open_analysis_jobs,
    }),
    { samples: 0, passed: 0, failed: 0, jobs: 0 },
  );

  return (
    <AppShell title="Genel bakış">
      <div className="space-y-6">
        <header>
          <h1 className="text-[24px] font-medium leading-[1.2] text-ink-primary">
            Laboratuvar genel bakışı
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            PostgreSQL görünümlerinden anlık örnek, QC ve yüksek riskli varyant özeti
          </p>
        </header>

        {error ? <ErrorBanner message={error} onRetry={loadDashboard} /> : null}

        {/* 4 compact number-only stat cards on one row */}
        <section aria-label="Özet metrikler" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="surface-card p-5">
            <p className="text-xs font-medium text-ink-secondary">Toplam örnek</p>
            <p className="mt-2 text-[28px] font-medium leading-none tabular-nums text-ink-primary">
              {totals.samples}
            </p>
            <p className="mt-2 text-xs text-ink-muted tabular-nums">{labs.length} aktif laboratuvar</p>
          </div>
          <div className="surface-card p-5">
            <p className="text-xs font-medium text-ink-secondary">Geçen QC</p>
            <p className="mt-2 text-[28px] font-medium leading-none tabular-nums text-[var(--accent)]">
              {totals.passed}
            </p>
            <p className="mt-2 text-xs text-ink-muted">Onaylanmış sekanslar</p>
          </div>
          <div className="surface-card p-5">
            <p className="text-xs font-medium text-ink-secondary">Kalan QC</p>
            <p className="mt-2 text-[28px] font-medium leading-none tabular-nums text-[var(--status-fail-fg)]">
              {totals.failed}
            </p>
            <p className="mt-2 text-xs text-ink-muted">İnceleme gerektiren</p>
          </div>
          <div className="surface-card p-5">
            <p className="text-xs font-medium text-ink-secondary">Açık analiz işi</p>
            <p className="mt-2 text-[28px] font-medium leading-none tabular-nums text-ink-primary">
              {totals.jobs}
            </p>
            <p className="mt-2 text-xs text-ink-muted">Bekleyen QC ve GC işleri</p>
          </div>
        </section>

        {/* Asymmetric 2/3 chart + 1/3 failed QC queue */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="surface-card p-5 lg:col-span-2">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[16px] font-medium text-ink-primary">
                  Laboratuvar aktivite ve QC dağılımı
                </h2>
                <p className="text-xs text-ink-muted">Kaynak: vw_lab_activity_dashboard</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-ink-secondary">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent)]" aria-hidden="true" />
                  Geçti
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" aria-hidden="true" />
                  Beklemede
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-red-600" aria-hidden="true" />
                  Kaldı
                </span>
              </div>
            </div>

            {loading ? (
              <TableSkeleton rows={3} />
            ) : labs.length === 0 ? (
              <EmptyState title="Laboratuvar verisi yok" description="Henüz kayıtlı laboratuvar bulunmuyor" />
            ) : (
              <div className="space-y-4">
                {labs.map((lab) => {
                  const seqTotal = Math.max(lab.total_sequences, 1);
                  const passPct = (lab.passed_qc_count / seqTotal) * 100;
                  const pendPct = (lab.pending_qc_count / seqTotal) * 100;
                  const failPct = (lab.failed_qc_count / seqTotal) * 100;

                  return (
                    <div key={lab.lab_id} className="rounded-lg border border-[var(--hairline)] p-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="locus-chip">{lab.lab_code}</span>
                          <span className="text-sm font-medium text-ink-primary">{lab.lab_name}</span>
                        </div>
                        <div className="flex items-center gap-3 font-mono text-xs tabular-nums text-ink-secondary">
                          <span>{lab.total_samples} örnek</span>
                          <span>
                            Ort. GC:{" "}
                            {lab.avg_gc_content !== null ? `%${lab.avg_gc_content.toFixed(2)}` : "—"}
                          </span>
                        </div>
                      </div>

                      <div
                        className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded bg-raised"
                        aria-label={`${lab.lab_name} QC dağılımı`}
                      >
                        <div style={{ width: `${passPct}%` }} className="bg-[var(--accent)]" />
                        <div style={{ width: `${pendPct}%` }} className="bg-amber-500" />
                        <div style={{ width: `${failPct}%` }} className="bg-red-600" />
                      </div>

                      <div className="mt-2 flex flex-wrap gap-4 text-xs tabular-nums text-ink-muted">
                        <span>Geçti: {lab.passed_qc_count}</span>
                        <span>Beklemede: {lab.pending_qc_count}</span>
                        <span>Kaldı: {lab.failed_qc_count}</span>
                        <span>Açık iş: {lab.open_analysis_jobs}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="surface-card p-5">
            <div className="mb-4">
              <h2 className="text-[16px] font-medium text-ink-primary">QC'den kalan örnekler</h2>
              <p className="text-xs text-ink-muted">Kaynak: vw_failed_qc_samples</p>
            </div>

            {loading ? (
              <TableSkeleton rows={3} />
            ) : failedQc.length === 0 ? (
              <EmptyState
                title="Kalan örnek yok"
                description="Kalite kontrolünden kalan sekans bulunmuyor"
              />
            ) : (
              <ul className="divide-y divide-[var(--hairline)]">
                {failedQc.map((item) => (
                  <li key={item.sequence_id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        to={`/samples?qc_status=FAILED&q=${encodeURIComponent(item.accession_code)}`}
                        className="locus-chip hover:border-[var(--accent)] hover:text-[var(--accent)]"
                      >
                        {item.accession_code}
                      </Link>
                      <QcStatusBadge status={item.qc_status} />
                    </div>
                    <p className="mt-1.5 text-xs text-ink-secondary">
                      {item.lab_name} · Donör: <span className="font-mono">{item.masked_donor_name}</span>
                    </p>
                    <p className="mt-1 font-mono text-xs tabular-nums text-ink-muted">
                      {item.sequence_length} bp · GC %{item.gc_content.toFixed(2)} ·{" "}
                      {formatDateTime(item.reviewed_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Variant risk table */}
        <section className="surface-card overflow-hidden">
          <div className="border-b border-[var(--hairline)] px-5 py-4">
            <h2 className="text-[16px] font-medium text-ink-primary">Yüksek riskli varyant raporu</h2>
            <p className="text-xs text-ink-muted">
              Kaynak: vw_variant_risk_report (Patojenik ve olası patojenik kümeler)
            </p>
          </div>

          {loading ? (
            <TableSkeleton rows={3} />
          ) : risks.length === 0 ? (
            <EmptyState
              title="Yüksek riskli varyant yok"
              description="Patojenik veya olası patojenik varyant kaydı bulunmuyor"
            />
          ) : (
            <div role="region" tabIndex={0} aria-label="Yüksek riskli varyantlar" className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">Gen bazlı yüksek riskli varyant özeti</caption>
                <thead>
                  <tr className="border-b border-[var(--hairline)] bg-canvas text-xs font-medium text-ink-secondary">
                    <th scope="col" className="px-4 py-2.5">Gen</th>
                    <th scope="col" className="px-4 py-2.5">Kromozom</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Toplam</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Patojenik</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Olası patojenik</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Maks. risk</th>
                    <th scope="col" className="px-4 py-2.5 text-right">Etkilenen örnek</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--hairline)]">
                  {risks.map((row) => (
                    <tr key={`${row.gene_symbol}-${row.chromosome}`} className="hover:bg-canvas/70">
                      <td className="px-4 py-3 font-medium">
                        <Link
                          to={`/variants?gene_symbol=${encodeURIComponent(row.gene_symbol)}`}
                          className="locus-chip hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          {row.gene_symbol}
                        </Link>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-ink-secondary">chr{row.chromosome}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">{row.total_variants}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-[var(--status-fail-fg)]">
                        {row.pathogenic_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {row.likely_pathogenic_count}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium">
                        {row.max_risk_score.toFixed(1)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {row.affected_sample_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
