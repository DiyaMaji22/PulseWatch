import { useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity,
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  type LucideIcon
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getErrorMessage } from '../utils/getErrorMessage';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locationState = location.state as { message?: string } | null;
  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(
    typeof locationState?.message === 'string' ? locationState.message : ''
  );
  const [loading, setLoading] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(form);
      navigate('/', { replace: true });
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to sign in. Check your connection and try again.'));
    } finally {
      setLoading(false);
    }
  };
  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Sign in to PulseWatch"
      description="Your services, checks, and incidents in one place."
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox>{error}</ErrorBox>}
        <Input label="Email address" icon={Mail}>
          <input
            className="input pl-10"
            type="email"
            required
            autoComplete="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="you@company.com"
          />
        </Input>
        <Input label="Password" icon={LockKeyhole}>
          <div className="relative">
            <input
              className="input px-10"
              type={showPassword ? 'text' : 'password'}
              required
              autoComplete="current-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="Your password"
            />
            <button
              type="button"
              className="absolute inset-y-0 right-3 text-slate-500 hover:text-slate-200"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </Input>
        <button className="btn-primary w-full py-3" disabled={loading}>
          {loading ? (
            'Signing in…'
          ) : (
            <>
              Sign in <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        New to PulseWatch?{' '}
        <Link className="font-semibold text-sky-400 hover:text-sky-300" to="/register">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}

interface AuthShellProps {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}

export function AuthShell({ eyebrow, title, description, children }: AuthShellProps) {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12">
      <div className="pointer-events-none absolute left-1/2 top-[-22rem] h-[44rem] w-[44rem] -translate-x-1/2 rounded-full bg-sky-500/10 blur-3xl" />
      <div className="relative w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-2.5">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-sky-400 text-slate-950">
            <Activity size={22} strokeWidth={2.5} />
          </div>
          <span className="text-xl font-bold tracking-tight text-white">
            Pulse<span className="text-sky-400">Watch</span>
          </span>
        </div>
        <section className="panel p-7 shadow-2xl sm:p-8">
          <p className="text-center text-xs font-bold uppercase tracking-[.22em] text-sky-400">
            {eyebrow}
          </p>
          <h1 className="mt-3 text-center text-2xl font-semibold tracking-tight text-white">
            {title}
          </h1>
          <p className="mt-2 text-center text-sm text-slate-500">{description}</p>
          <div className="mt-7">{children}</div>
        </section>
        <p className="mt-6 text-center text-xs text-slate-600">
          Continuous visibility for the systems you depend on.
        </p>
      </div>
    </main>
  );
}

interface InputProps {
  label: string;
  icon: LucideIcon;
  children: ReactNode;
}

function Input({ label, icon: Icon, children }: InputProps) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-slate-400">{label}</span>
      <div className="relative">
        <Icon size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-600" />
        {children}
      </div>
    </label>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-rose-500/20 bg-rose-500/10 px-3.5 py-3 text-sm text-rose-300"
    >
      {children}
    </div>
  );
}
