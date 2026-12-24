import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, LockKeyhole, Mail, UserRound, type LucideIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getErrorMessage } from '../utils/getErrorMessage';
import { AuthShell, ErrorBox } from './Login';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setFieldError('');
    if (form.password.length < 8) {
      setFieldError('Use at least 8 characters for your password.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setFieldError('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await register({ name: form.name, email: form.email, password: form.password });
      navigate('/', { replace: true });
    } catch (err: unknown) {
      setError(getErrorMessage(err, 'Unable to create your account. Try again.'));
    } finally {
      setLoading(false);
    }
  };
  return (
    <AuthShell
      eyebrow="Get started"
      title="Create your workspace"
      description="Start tracking uptime in a few seconds."
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <ErrorBox>{error}</ErrorBox>}
        {fieldError && <ErrorBox>{fieldError}</ErrorBox>}
        <Field label="Full name" icon={UserRound}>
          <input
            className="input pl-10"
            required
            minLength={2}
            maxLength={80}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Ada Lovelace"
            autoComplete="name"
          />
        </Field>
        <Field label="Email address" icon={Mail}>
          <input
            className="input pl-10"
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="you@company.com"
            autoComplete="email"
          />
        </Field>
        <Field label="Password" icon={LockKeyhole}>
          <input
            className="input pl-10"
            required
            type="password"
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="At least 8 characters"
            autoComplete="new-password"
          />
        </Field>
        <Field label="Confirm password" icon={LockKeyhole}>
          <input
            className="input pl-10"
            required
            type="password"
            value={form.confirmPassword}
            onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
            placeholder="Repeat your password"
            autoComplete="new-password"
          />
        </Field>
        <button className="btn-primary w-full py-3" disabled={loading}>
          {loading ? (
            'Creating account…'
          ) : (
            <>
              Create account <ArrowRight size={16} />
            </>
          )}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Already have an account?{' '}
        <Link className="font-semibold text-sky-400 hover:text-sky-300" to="/login">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

interface FieldProps {
  label: string;
  icon: LucideIcon;
  children: ReactNode;
}

function Field({ label, icon: Icon, children }: FieldProps) {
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
