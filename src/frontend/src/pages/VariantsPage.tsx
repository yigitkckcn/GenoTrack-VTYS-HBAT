import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { api, ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../components/AppShell";
import { ClinicalSignificanceBadge } from "../components/Badges";
import { EmptyState, ErrorBanner, PaginationBar, TableSkeleton } from "../components/Feedback";
import { Modal } from "../components/Modal";
import type {
  ClinicalSignificance,
  PaginationMeta,
  SequenceItem,
  Variant,
} from "../types/api";

export function VariantsPage() {
  const { token, canWrite, isAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [variants, setVariants] = useState<Variant[]>([]);
  const [sequences, setSequences] = useState<SequenceItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    page_size: 20,
    total_items: 0,
    total_pages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const geneSymbol = searchParams.get("gene_symbol") ?? "";
  const chromosome = searchParams.get("chromosome") ?? "";
  const positionMin = searchParams.get("position_min") ?? "";
  const positionMax = searchParams.get("position_max") ?? "";
  const motif = searchParams.get("motif") ?? "";
  const significance = (searchParams.get("clinical_significance") as ClinicalSignificance | "") ?? "";
  const page = Number(searchParams.get("page") ?? "1") || 1;

  // Create variant modal
  const [createOpen, setCreateOpen] = useState(false);
  const [formSeqId, setFormSeqId] = useState("");
  const [formGene, setFormGene] = useState("");
  const [formChr, setFormChr] = useState("17");
  const [formPos, setFormPos] = useState("");
  const [formRef, setFormRef] = useState("");
  const [formAlt, setFormAlt] = useState("");
  const [formSig, setFormSig] = useState<ClinicalSignificance>("UNCERTAIN");
  const [formRisk, setFormRisk] = useState("50");
  const [formError, setFormError] = useState<{ code?: string; message: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadVariants = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const [varRes, seqRes] = await Promise.all([
        api.listVariants(token, {
          gene_symbol: geneSymbol || undefined,
          chromosome: chromosome || undefined,
          position_min: positionMin ? Number(positionMin) : undefined,
          position_max: positionMax ? Number(positionMax) : undefined,
          clinical_significance: significance || undefined,
          motif: motif || undefined,
          page,
          page_size: 20,
        }),
        api.listSequences(token, { page_size: 100 }),
      ]);
      setVariants(varRes.data);
      setPagination(varRes.pagination);
      setSequences(seqRes.data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Varyantlar yüklenemedi");
    } finally {
      setLoading(false);
    }
  }, [token, geneSymbol, chromosome, positionMin, positionMax, significance, motif, page]);

  useEffect(() => {
    loadVariants();
  }, [loadVariants]);

  const updateFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.set("page", "1");
    setSearchParams(next);
  };

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    if (!token) return;
    setFormError(null);
    setSubmitting(true);
    try {
      await api.createVariant(token, {
        sequence_id: Number(formSeqId),
        gene_symbol: formGene.trim(),
        chromosome: formChr.trim(),
        position: Number(formPos),
        ref_allele: formRef.trim(),
        alt_allele: formAlt.trim(),
        clinical_significance: formSig,
        risk_score: Number(formRisk),
      });
      setCreateOpen(false);
      setFormGene("");
      setFormPos("");
      setFormRef("");
      setFormAlt("");
      await loadVariants();
    } catch (err) {
      setFormError(
        err instanceof ApiError
          ? { code: err.code, message: err.message }
          : { message: "Varyant kaydedilemedi" },
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!token) return;
    try {
      await api.deleteVariant(token, id);
      await loadVariants();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Varyant silinemedi");
    }
  };

  return (
    <AppShell title="Varyant ve motif">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-[24px] font-medium leading-[1.2] text-ink-primary">
              Varyant ve motif arama
            </h1>
            <p className="mt-1 text-[13px] text-ink-secondary">
              Bileşik gen-kromozom-pozisyon indeksi (idx_variants_gene_chr_pos) üzerinden hızlı sorgulama
            </p>
          </div>
          {canWrite ? (
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                if (!formSeqId && sequences.length > 0) setFormSeqId(String(sequences[0].id));
                setCreateOpen(true);
              }}
              className="btn-primary"
            >
              <Plus size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Yeni varyant ekle</span>
            </button>
          ) : null}
        </div>

        <section
          aria-label="Varyant arama filtreleri"
          className="surface-card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-6"
        >
          <div>
            <label htmlFor="v-gene" className="mb-1 block text-xs font-medium text-ink-secondary">
              Gen sembolü
            </label>
            <input
              id="v-gene"
              value={geneSymbol}
              onChange={(e) => updateFilter("gene_symbol", e.target.value)}
              placeholder="BRCA1"
              className="field-input font-mono"
            />
          </div>
          <div>
            <label htmlFor="v-chr" className="mb-1 block text-xs font-medium text-ink-secondary">
              Kromozom
            </label>
            <input
              id="v-chr"
              value={chromosome}
              onChange={(e) => updateFilter("chromosome", e.target.value)}
              placeholder="17"
              className="field-input font-mono"
            />
          </div>
          <div>
            <label htmlFor="v-pmin" className="mb-1 block text-xs font-medium text-ink-secondary">
              Min. pozisyon
            </label>
            <input
              id="v-pmin"
              type="number"
              min={1}
              value={positionMin}
              onChange={(e) => updateFilter("position_min", e.target.value)}
              className="field-input font-mono"
            />
          </div>
          <div>
            <label htmlFor="v-pmax" className="mb-1 block text-xs font-medium text-ink-secondary">
              Maks. pozisyon
            </label>
            <input
              id="v-pmax"
              type="number"
              min={1}
              value={positionMax}
              onChange={(e) => updateFilter("position_max", e.target.value)}
              className="field-input font-mono"
            />
          </div>
          <div>
            <label htmlFor="v-motif" className="mb-1 block text-xs font-medium text-ink-secondary">
              DNA motifi
            </label>
            <input
              id="v-motif"
              value={motif}
              onChange={(e) => updateFilter("motif", e.target.value)}
              placeholder="ATGCG"
              className="field-input font-mono"
            />
          </div>
          <div>
            <label htmlFor="v-sig" className="mb-1 block text-xs font-medium text-ink-secondary">
              Klinik önem
            </label>
            <select
              id="v-sig"
              value={significance}
              onChange={(e) => updateFilter("clinical_significance", e.target.value)}
              className="field-input"
            >
              <option value="">Tümü</option>
              <option value="PATHOGENIC">Patojenik</option>
              <option value="LIKELY_PATHOGENIC">Olası patojenik</option>
              <option value="UNCERTAIN">Belirsiz</option>
              <option value="LIKELY_BENIGN">Olası benign</option>
              <option value="BENIGN">Benign</option>
            </select>
          </div>
        </section>

        {error ? <ErrorBanner message={error} onRetry={loadVariants} /> : null}

        <section className="surface-card overflow-hidden">
          {loading ? (
            <TableSkeleton rows={4} />
          ) : variants.length === 0 ? (
            <EmptyState
              title="Varyant bulunamadı"
              description="Arama ölçütlerine uyan varyant kaydı yok"
              actionLabel={
                geneSymbol || chromosome || positionMin || positionMax || motif || significance
                  ? "Filtreleri temizle"
                  : undefined
              }
              onAction={() => setSearchParams(new URLSearchParams())}
            />
          ) : (
            <>
              <div role="region" tabIndex={0} aria-label="Varyantlar tablosu" className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">Genomik varyant kayıtları</caption>
                  <thead>
                    <tr className="border-b border-[var(--hairline)] bg-canvas text-xs font-medium text-ink-secondary">
                      <th scope="col" className="px-4 py-2.5">Gen</th>
                      <th scope="col" className="px-4 py-2.5">Lokus</th>
                      <th scope="col" className="px-4 py-2.5">Değişim</th>
                      <th scope="col" className="px-4 py-2.5">Klinik önem</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Risk skoru</th>
                      <th scope="col" className="px-4 py-2.5 text-right">Sekans ID</th>
                      {isAdmin ? <th scope="col" className="px-4 py-2.5 text-right">Sil</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--hairline)]">
                    {variants.map((v) => (
                      <tr key={v.id} className="hover:bg-canvas/70">
                        <td className="px-4 py-3">
                          <span className="locus-chip font-medium">{v.gene_symbol}</span>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums text-ink-primary">
                          chr{v.chromosome}:{v.position}
                        </td>
                        <td className="px-4 py-3">
                          <span className="locus-chip">
                            {v.ref_allele} &gt; {v.alt_allele}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <ClinicalSignificanceBadge value={v.clinical_significance} />
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {v.risk_score.toFixed(1)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-ink-muted">
                          #{v.sequence_id}
                        </td>
                        {isAdmin ? (
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleDelete(v.id)}
                              aria-label={`${v.gene_symbol} varyantını sil`}
                              className="btn-secondary min-h-[28px] px-2 text-xs text-[var(--status-fail-fg)]"
                            >
                              <Trash2 size={13} strokeWidth={1.5} aria-hidden="true" />
                            </button>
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

      <Modal isOpen={createOpen} title="Yeni varyant ekle" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          {formError ? <ErrorBanner code={formError.code} message={formError.message} /> : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cv-seq" className="mb-1 block text-xs font-medium text-ink-primary">
                Sekans
              </label>
              <select
                id="cv-seq"
                required
                value={formSeqId}
                onChange={(e) => setFormSeqId(e.target.value)}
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
              <label htmlFor="cv-gene" className="mb-1 block text-xs font-medium text-ink-primary">
                Gen sembolü
              </label>
              <input
                id="cv-gene"
                required
                value={formGene}
                onChange={(e) => setFormGene(e.target.value)}
                placeholder="BRCA1"
                className="field-input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <label htmlFor="cv-chr" className="mb-1 block text-xs font-medium text-ink-primary">
                Kromozom
              </label>
              <input
                id="cv-chr"
                required
                value={formChr}
                onChange={(e) => setFormChr(e.target.value)}
                className="field-input font-mono"
              />
            </div>
            <div>
              <label htmlFor="cv-pos" className="mb-1 block text-xs font-medium text-ink-primary">
                Pozisyon
              </label>
              <input
                id="cv-pos"
                type="number"
                min={1}
                required
                value={formPos}
                onChange={(e) => setFormPos(e.target.value)}
                className="field-input font-mono"
              />
            </div>
            <div>
              <label htmlFor="cv-ref" className="mb-1 block text-xs font-medium text-ink-primary">
                Ref alel
              </label>
              <input
                id="cv-ref"
                required
                value={formRef}
                onChange={(e) => setFormRef(e.target.value)}
                placeholder="C"
                className="field-input font-mono"
              />
            </div>
            <div>
              <label htmlFor="cv-alt" className="mb-1 block text-xs font-medium text-ink-primary">
                Alt alel
              </label>
              <input
                id="cv-alt"
                required
                value={formAlt}
                onChange={(e) => setFormAlt(e.target.value)}
                placeholder="T"
                className="field-input font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cv-sig" className="mb-1 block text-xs font-medium text-ink-primary">
                Klinik önem
              </label>
              <select
                id="cv-sig"
                value={formSig}
                onChange={(e) => setFormSig(e.target.value as ClinicalSignificance)}
                className="field-input"
              >
                <option value="BENIGN">Benign</option>
                <option value="LIKELY_BENIGN">Olası benign</option>
                <option value="UNCERTAIN">Belirsiz</option>
                <option value="LIKELY_PATHOGENIC">Olası patojenik</option>
                <option value="PATHOGENIC">Patojenik</option>
              </select>
            </div>
            <div>
              <label htmlFor="cv-risk" className="mb-1 block text-xs font-medium text-ink-primary">
                Risk skoru (0–100)
              </label>
              <input
                id="cv-risk"
                type="number"
                min={0}
                max={100}
                step="0.5"
                value={formRisk}
                onChange={(e) => setFormRisk(e.target.value)}
                className="field-input font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">
              Vazgeç
            </button>
            <button type="submit" disabled={submitting} className="btn-primary">
              {submitting ? "Kaydediliyor..." : "Varyantı kaydet"}
            </button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
