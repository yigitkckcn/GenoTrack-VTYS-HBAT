import { useEffect, useState, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import {
  Activity,
  Building2,
  Cpu,
  Dna,
  FlaskConical,
  LogOut,
  Menu,
  Users,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { HealthResponse } from "../types/api";
import { formatRoleLabel } from "../utils/dna";
import { BrandLockup } from "./BrandMark";

const NAV_ITEMS = [
  { to: "/", label: "Genel bakış", icon: Activity },
  { to: "/samples", label: "Örnekler ve diziler", icon: FlaskConical },
  { to: "/variants", label: "Varyant ve motif", icon: Dna },
  { to: "/donors", label: "Donörler", icon: Users },
  { to: "/labs", label: "Laboratuvarlar", icon: Building2 },
  { to: "/jobs", label: "Analiz işleri", icon: Cpu },
];

export function AppShell({ title, children }: { title: string; children: ReactNode }) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    document.title = `${title} — GenoTrack`;
  }, [title]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const checkHealth = () => {
      api
        .health()
        .then((res) => {
          if (!cancelled) {
            setHealth(res);
            timer = window.setTimeout(checkHealth, 30_000);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setHealth({ status: "error", database: "disconnected" });
            timer = window.setTimeout(checkHealth, 3_000);
          }
        });
    };

    checkHealth();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  const isChecking = health === null;
  const isHealthy = health?.status === "ok" && health?.database === "connected";

  const renderNavLinks = (onNavigate?: () => void) => (
    <div className="space-y-1">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          onClick={onNavigate}
          className={({ isActive }) =>
            `flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[14px] font-medium transition-colors duration-150 ${
              isActive
                ? "bg-[var(--bg-raised)] text-[var(--accent)]"
                : "text-ink-secondary hover:bg-canvas hover:text-ink-primary"
            }`
          }
        >
          <Icon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <a href="#main-content" className="skip-link">
        İçeriğe atla
      </a>

      <div className="flex min-h-screen">
        {/* Desktop Sidebar (248px) */}
        <aside className="hidden w-[248px] shrink-0 flex-col border-r border-[var(--hairline)] bg-surface lg:flex">
          <div className="flex h-14 items-center border-b border-[var(--hairline)] px-4">
            <BrandLockup />
          </div>
          <nav aria-label="Ana gezinme" className="flex-1 px-3 py-4">
            <p className="mb-2 px-2.5 text-xs font-medium text-ink-muted">Çalışma alanı</p>
            {renderNavLinks()}
          </nav>
          <div className="border-t border-[var(--hairline)] p-4 text-xs text-ink-muted">
            <p className="font-medium text-ink-secondary">{user?.full_name}</p>
            <p className="mt-0.5 truncate">{user?.email}</p>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen ? (
          <div
            className="fixed inset-0 z-40 flex bg-slate-900/40 lg:hidden"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileOpen(false);
            }}
          >
            <aside
              id="mobile-nav"
              className="flex w-[260px] flex-col border-r border-[var(--hairline)] bg-surface"
            >
              <div className="flex h-14 items-center justify-between border-b border-[var(--hairline)] px-4">
                <BrandLockup />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Menüyü kapat"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-raised"
                >
                  <X size={18} strokeWidth={1.5} />
                </button>
              </div>
              <nav aria-label="Mobil gezinme" className="flex-1 px-3 py-4">
                {renderNavLinks(() => setMobileOpen(false))}
              </nav>
            </aside>
          </div>
        ) : null}

        {/* Content Column */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--hairline)] bg-surface px-4 lg:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-expanded={mobileOpen}
                aria-controls="mobile-nav"
                aria-label="Menüyü aç"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-input)] text-ink-primary lg:hidden"
              >
                <Menu size={18} strokeWidth={1.5} />
              </button>
              <span className="text-sm font-medium text-ink-secondary lg:hidden">GenoTrack</span>
            </div>

            <div className="flex items-center gap-2 sm:gap-3">
              <div
                role="status"
                className={`inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded border px-2.5 py-1 text-xs font-medium ${
                  isChecking
                    ? "border-[var(--hairline)] bg-canvas text-ink-secondary"
                    : isHealthy
                      ? "border-[var(--status-pass-border)] bg-[var(--status-pass-bg)] text-[var(--status-pass-fg)]"
                      : "border-[var(--status-fail-border)] bg-[var(--status-fail-bg)] text-[var(--status-fail-fg)]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isChecking
                      ? "bg-ink-muted"
                      : isHealthy
                        ? "bg-[var(--status-pass-fg)]"
                        : "bg-[var(--status-fail-fg)]"
                  }`}
                />
                {isChecking ? (
                  <span>VT kontrol ediliyor</span>
                ) : isHealthy ? (
                  <span>
                    <span className="hidden sm:inline">Sistem çevrimiçi · </span>VT bağlı
                  </span>
                ) : (
                  <span>VT bağlantısı yok</span>
                )}
              </div>

              {user ? (
                <span className="hidden whitespace-nowrap rounded border border-[var(--hairline)] bg-canvas px-2.5 py-1 text-xs font-medium text-ink-secondary sm:inline-block">
                  {formatRoleLabel(user.role)}
                </span>
              ) : null}

              <button
                type="button"
                onClick={logout}
                className="btn-secondary min-h-[32px] shrink-0 whitespace-nowrap px-2.5 text-xs"
              >
                <LogOut size={14} strokeWidth={1.5} aria-hidden="true" />
                <span>Çıkış yap</span>
              </button>
            </div>
          </header>

          <main id="main-content" className="mx-auto w-full max-w-[1440px] flex-1 p-4 lg:p-6">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
