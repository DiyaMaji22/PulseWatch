import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, LockKeyhole, Mail, UserRound, type LucideIcon } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
        <Field id="register-name" label="Full name" icon={UserRound}>
          <Input
            id="register-name"
            className="pl-9"
            required
            minLength={2}
            maxLength={80}
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Ada Lovelace"
            autoComplete="name"
          />
        </Field>
        <Field id="register-email" label="Email address" icon={Mail}>
          <Input
            id="register-email"
            className="pl-9"
            required
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="you@company.com"
            autoComplete="email"
          />
        </Field>
        <Field id="register-password" label="Password" icon={LockKeyhole}>
          <Input
            id="register-password"
            className="pl-9"
            required
            type="password"
            minLength={8}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="At least 8 characters"
            autoComplete="new-password"
          />
        </Field>
        <Field id="register-confirm-password" label="Confirm password" icon={LockKeyhole}>
          <Input
            id="register-confirm-password"
            className="pl-9"
            required
            type="password"
            value={form.confirmPassword}
            onChange={(e) => setForm({ ...form, confirmPassword: e.target.value })}
            placeholder="Repeat your password"
            autoComplete="new-password"
          />
        </Field>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? (
            'Creating account…'
          ) : (
            <>
              Create account <ArrowRight size={15} />
            </>
          )}
        </Button>
      </form>
      <p className="mt-6 border-t border-border pt-5 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link
          className="font-semibold text-foreground underline underline-offset-4 hover:text-foreground/75"
          to="/login"
        >
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

interface FieldProps {
  id: string;
  label: string;
  icon: LucideIcon;
  children: ReactNode;
}

function Field({ id, label, icon: Icon, children }: FieldProps) {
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
