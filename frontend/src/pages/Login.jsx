import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { parseError } from '../api/client.js';
import { Field } from '../components/ui.jsx';
import { useRegistrationEnabled } from '../hooks/useRegistrationEnabled.js';
import AuthShell from './AuthShell.jsx';

export default function Login() {
  const { login } = useAuth();
  const registrationEnabled = useRegistrationEnabled();
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) errs.email = 'Enter a valid email address';
    if (!form.password) errs.password = 'Enter your password';
    setErrors(errs);
    setFormError('');
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const u = await login(form.email.trim(), form.password);
      navigate(u.role === 'ADMIN' ? '/admin' : '/dashboard', { replace: true });
    } catch (err) {
      setFormError(parseError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Welcome back" subtitle="Log in to see your meals, expenses and balance." footer={registrationEnabled ? <>New here? <Link to="/register" className="font-semibold text-brand-700 hover:underline">Create an account</Link></> : <>Need an account? Ask an administrator to add you.</>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <div role="alert" className="rounded-xl border border-red-200 bg-payable-soft px-3.5 py-2.5 text-sm text-payable">{formError}</div>}
        <Field label="Email" error={errors.email}>
          {(p) => <input {...p} type="email" autoComplete="email" className={`input ${errors.email ? 'input-error' : ''}`} value={form.email} onChange={set('email')} placeholder="you@example.com" />}
        </Field>
        <Field label="Password" error={errors.password}>
          {(p) => (
            <div className="relative">
              <input {...p} type={show ? 'text' : 'password'} autoComplete="current-password" className={`input pr-11 ${errors.password ? 'input-error' : ''}`} value={form.password} onChange={set('password')} />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700" aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          )}
        </Field>
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Log in
        </button>
      </form>
    </AuthShell>
  );
}
