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
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '../context/AuthContext';
import AuroraBackdrop from '../components/AuroraBackdrop';
import ThemeToggle from '../components/ThemeToggle';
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
        <AuthField id="login-email" label="Email address" icon={Mail}>
          <Input
            id="login-email"
            className="pl-9"
            type="email"
            required
            autoComplete="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="you@company.com"
          />
        </AuthField>
        <AuthField id="login-password" label="Password" icon={LockKeyhole}>
          <Input
            id="login-password"
            className="pl-9 pr-10"
            type={showPassword ? 'text' : 'password'}
            required
            autoComplete="current-password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Your password"
          />
          <button
            type="button"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground transition-colors hover:text-foreground"
            onClick={() => setShowPassword(!showPassword)}
          >
            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        </AuthField>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? (
            'Signing in…'
          ) : (
            <>
              Sign in <ArrowRight size={15} />
            </>
          )}
        </Button>
      </form>
      <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        New to PulseWatch?{' '}
        <Link
          className="font-semibold text-foreground underline underline-offset-4 hover:text-foreground/75"
          to="/register"
        >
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
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-4 py-12">
      <AuroraBackdrop intensity="subtle" />
      <div className="fixed left-5 right-5 top-5 z-20 flex items-center justify-between">
        <Link
          to="/home"
          className="font-display text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground transition-colors hover:text-foreground"
        >
          ← Home
        </Link>
        <ThemeToggle />
      </div>
      <div className="relative z-10 w-full max-w-md">
        <div className="mb-7 text-center">
          <p className="editorial-kicker">The Uptime Monitor</p>
          <div className="mt-2 flex items-center justify-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-[var(--radius)] bg-primary text-primary-foreground">
              <Activity size={18} strokeWidth={2.25} />
            </span>
            <span className="font-display text-4xl font-light uppercase tracking-tight text-foreground">
              PulseWatch
            </span>
          </div>
          <div className="editorial-rule-double mt-4" />
        </div>
        <Card className="border-border bg-card/85 backdrop-blur-md">
          <CardHeader className="pb-0 text-center sm:p-8 sm:pb-0">
            <p className="editorial-kicker">{eyebrow}</p>
            <h1 className="mt-2 font-serif text-3xl font-semibold tracking-tight text-foreground">
              {title}
            </h1>
            <p className="mt-1.5 text-sm text-muted-foreground">{description}</p>
          </CardHeader>
          <CardContent className="pt-6 sm:p-8 sm:pt-6">{children}</CardContent>
        </Card>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          Continuous visibility for the systems you depend on.
        </p>
      </div>
    </main>
  );
}

interface AuthFieldProps {
  id: string;
  label: string;
  icon: LucideIcon;
  children: ReactNode;
}

function AuthField({ id, label, icon: Icon, children }: AuthFieldProps) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Icon
          size={15}
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        {children}
      </div>
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}
