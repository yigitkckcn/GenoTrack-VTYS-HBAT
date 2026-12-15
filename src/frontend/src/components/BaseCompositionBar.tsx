import { analyzeDnaInput } from "../utils/dna";

export function BaseCompositionBar({ rawSequence }: { rawSequence: string }) {
  const analysis = analyzeDnaInput(rawSequence);
  const total = analysis.totalLength;
  const gcCount = analysis.counts.G + analysis.counts.C;
  const atCount = analysis.counts.A + analysis.counts.T;
  const nCount = analysis.counts.N;

  const pct = (value: number) => (total > 0 ? (value / total) * 100 : 0);

  return (
    <div
      aria-live="polite"
      className="rounded-lg border border-[var(--hairline)] bg-canvas p-3 text-xs"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium text-ink-secondary">Nükleotid bileşimi önizlemesi</span>
        <span className="font-mono tabular-nums text-ink-primary">
          {total} bp · GC %{analysis.gcPercent.toFixed(2)}
        </span>
      </div>

      <div className="flex h-2 w-full overflow-hidden rounded bg-raised" aria-hidden="true">
        <div
          style={{ width: `${pct(gcCount)}%` }}
          className="bg-[var(--accent)] transition-[width] duration-150"
        />
        <div style={{ width: `${pct(atCount)}%` }} className="bg-slate-400" />
        <div style={{ width: `${pct(nCount)}%` }} className="bg-amber-500" />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-3 font-mono text-[11px] text-ink-secondary tabular-nums">
        <span>G+C: {gcCount}</span>
        <span>A+T: {atCount}</span>
        <span>N: {nCount}</span>
        {analysis.fastaHeader ? (
          <span className="text-ink-muted">Başlık: {analysis.fastaHeader}</span>
        ) : null}
      </div>

      {analysis.invalidChars.length > 0 ? (
        <p className="mt-2 font-medium text-[var(--status-fail-fg)]">
          Geçersiz baz karakteri algılandı ({analysis.invalidChars.join(", ")}). Sunucu 422
          doğrulamasını test etmek için yine de gönderebilirsiniz
        </p>
      ) : null}
    </div>
  );
}
