import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Lock,
  Minus,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import type { ClinicalSignificance, JobStatus, QcStatus } from "../types/api";

export function QcStatusBadge({ status }: { status: QcStatus | null | undefined }) {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-ink-muted">
        <Minus size={13} strokeWidth={1.5} aria-hidden="true" />
        <span>Sekans yok</span>
      </span>
    );
  }

  if (status === "PASSED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-pass-fg)]">
        <CheckCircle2 size={13} strokeWidth={1.5} aria-hidden="true" />
        <span>Geçti</span>
      </span>
    );
  }

  if (status === "FAILED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border-2 border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-fail-fg)]">
        <XCircle size={13} strokeWidth={1.5} aria-hidden="true" />
        <span>Kaldı</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-dashed border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-warn-fg)]">
      <Clock size={13} strokeWidth={1.5} aria-hidden="true" />
      <span>Beklemede</span>
    </span>
  );
}

export function ClinicalSignificanceBadge({ value }: { value: ClinicalSignificance }) {
  switch (value) {
    case "PATHOGENIC":
      return (
        <span className="inline-flex items-center gap-1.5 rounded border-2 border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-fail-fg)]">
          <ShieldAlert size={13} strokeWidth={1.5} aria-hidden="true" />
          <span>Patojenik</span>
        </span>
      );
    case "LIKELY_PATHOGENIC":
      return (
        <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-fail-fg)]">
          <AlertTriangle size={13} strokeWidth={1.5} aria-hidden="true" />
          <span>Olası patojenik</span>
        </span>
      );
    case "UNCERTAIN":
      return (
        <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-warn-fg)]">
          <AlertCircle size={13} strokeWidth={1.5} aria-hidden="true" />
          <span>Belirsiz</span>
        </span>
      );
    case "LIKELY_BENIGN":
      return (
        <span className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-ink-secondary">
          <Minus size={13} strokeWidth={1.5} aria-hidden="true" />
          <span>Olası benign</span>
        </span>
      );
    case "BENIGN":
      return (
        <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-pass-fg)]">
          <CheckCircle2 size={13} strokeWidth={1.5} aria-hidden="true" />
          <span>Benign</span>
        </span>
      );
  }
}

export function JobStatusBadge({ status }: { status: JobStatus }) {
  if (status === "COMPLETED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-pass-fg)]">
        <CheckCircle2 size={13} strokeWidth={1.5} aria-hidden="true" />
        <span>Tamamlandı</span>
      </span>
    );
  }
  if (status === "FAILED") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-fail-fg)]">
        <XCircle size={13} strokeWidth={1.5} aria-hidden="true" />
        <span>Başarısız</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-warn-fg)]">
      <Clock size={13} strokeWidth={1.5} aria-hidden="true" />
      <span>{status === "RUNNING" ? "Çalışıyor" : "Beklemede"}</span>
    </span>
  );
}

export function MaskedBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-2 py-0.5 text-xs font-medium text-[var(--status-info-fg)]">
      <Lock size={12} strokeWidth={1.5} aria-hidden="true" />
      <span>Salt okunur · VT maskeli</span>
    </span>
  );
}
