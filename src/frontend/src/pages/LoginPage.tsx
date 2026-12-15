import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { BrandLockup } from "../components/BrandMark";
import { ErrorBanner } from "../components/Feedback";

const ROLE_DIRECTORY = [
  {
    email: "admin@genotrack.local",
    role: "Yönetici",
    scope: "Tam CRUD, laboratuvar yönetimi, silme yetkisi",
  },
  {
    email: "tech@genotrack.local",
    role: "Lab teknisyeni",
    scope: "Örnek/dizi kaydı (SP), QC tamamlama, varyant girişi",
  },
  {
    email: "researcher@genotrack.local",
    role: "Araştırmacı",
    scope: "Salt okunur analiz ve VT maskeli donör görünümü",
  },
];

export function LoginPage() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string } | null>(null);

  useEffect(() => {
    document.title = "Oturum aç — GenoTrack";
  }, []);

  if (user) {
    return <Navigate to="/" replace />;
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (err) {
      if (err instanceof ApiError) {
        setError({
          code: err.code,
          message:
            err.status === 401
              ? "E-posta veya parola hatalı"
              : err.message,
        });
      } else {
        setError({ message: "Oturum açılamadı" });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-8">
      <div className="w-full max-w-[420px] space-y-6">
        <div className="flex justify-center">
          <BrandLockup />
        </div>

        <section className="surface-card p-6">
          <h1 className="text-[22px] font-medium text-ink-primary">Laboratuvar oturumu</h1>
          <p className="mt-1 text-[13px] text-ink-secondary">
            Genomik örnek, DNA dizisi ve varyant kayıtlarına rol bazlı erişim
          </p>

          {error ? (
            <div className="mt-4">
              <ErrorBanner code={error.code} message={error.message} />
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div>
              <label htmlFor="login-email" className="mb-1.5 block text-[13px] font-medium text-ink-primary">
                E-posta adresi
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ornek@genotrack.local"
                className="field-input"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="mb-1.5 block text-[13px] font-medium text-ink-primary">
                Parola
              </label>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field-input"
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full min-h-[40px]">
              {submitting ? "Doğrulanıyor..." : "Oturum aç"}
            </button>
          </form>
        </section>

        <section className="surface-card p-4">
          <h2 className="text-[13px] font-medium text-ink-primary">Demo rol hesapları</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            E-posta alanını doldurmak için satıra tıklayın (parolayı ortam yöneticinizden alın)
          </p>
          <div className="mt-3 divide-y divide-[var(--hairline)]">
            {ROLE_DIRECTORY.map((item) => (
              <button
                key={item.email}
                type="button"
                onClick={() => setEmail(item.email)}
                className="flex w-full items-start justify-between gap-3 py-2 text-left transition-colors duration-150 hover:bg-canvas"
              >
                <div>
                  <span className="locus-chip">{item.email}</span>
                  <p className="mt-1 text-xs text-ink-secondary">{item.scope}</p>
                </div>
                <span className="shrink-0 text-xs font-medium text-ink-primary">{item.role}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
