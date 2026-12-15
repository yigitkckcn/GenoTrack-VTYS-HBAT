import { AlertCircle, ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import type { PaginationMeta } from "../types/api";

export function ErrorBanner({
  message,
  code,
  onRetry,
}: {
  message: string;
  code?: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] px-4 py-3 text-sm text-[var(--status-fail-fg)]"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle size={16} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          {code ? <span className="mr-2 font-mono text-xs font-medium">[{code}]</span> : null}
          <span>{message}</span>
        </div>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn-secondary text-xs">
          Tekrar dene
        </button>
      ) : null}
    </div>
  );
}

export function TableSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Veriler yükleniyor"
      className="space-y-2 p-4"
    >
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="h-10 rounded-lg bg-raised opacity-75" />
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div role="status" className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <Inbox size={24} strokeWidth={1.5} className="mb-3 text-ink-muted" aria-hidden="true" />
      <h3 className="text-[15px] font-medium text-ink-primary">{title}</h3>
      <p className="mt-1 max-w-md text-[13px] text-ink-secondary">{description}</p>
      {actionLabel && onAction ? (
        <button type="button" onClick={onAction} className="btn-secondary mt-4">
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function PaginationBar({
  pagination,
  onPageChange,
}: {
  pagination: PaginationMeta;
  onPageChange: (nextPage: number) => void;
}) {
  if (pagination.total_pages <= 1 && pagination.total_items <= pagination.page_size) {
    return (
      <div className="flex items-center justify-between border-t border-[var(--hairline)] px-4 py-2.5 text-xs text-ink-muted tabular-nums">
        <span>Toplam {pagination.total_items} kayıt</span>
        <span>Sayfa 1 / 1</span>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between border-t border-[var(--hairline)] px-4 py-2.5 text-xs text-ink-secondary tabular-nums">
      <span>Toplam {pagination.total_items} kayıt</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(pagination.page - 1)}
          disabled={pagination.page <= 1}
          aria-label="Önceki sayfa"
          className="btn-secondary min-h-[28px] px-2 text-xs disabled:opacity-40"
        >
          <ChevronLeft size={14} strokeWidth={1.5} />
        </button>
        <span>
          Sayfa {pagination.page} / {pagination.total_pages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(pagination.page + 1)}
          disabled={pagination.page >= pagination.total_pages}
          aria-label="Sonraki sayfa"
          className="btn-secondary min-h-[28px] px-2 text-xs disabled:opacity-40"
        >
          <ChevronRight size={14} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
}
