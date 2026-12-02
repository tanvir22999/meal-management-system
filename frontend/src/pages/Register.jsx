import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { parseError } from '../api/client.js';
import { useRegistrationEnabled } from '../hooks/useRegistrationEnabled.js';
import { Field } from '../components/ui.jsx';
import AuthShell from './AuthShell.jsx';

function validate(f) {
  const e = {};
  const name = f.name.trim();
  if (name.length < 2) e.name = 'Enter your full name (at least 2 characters)';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = 'Enter a valid email address';
  if (f.password.length < 8) e.password = 'Use at least 8 characters';
  else if (!/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = 'Include both letters and numbers';
  if (f.confirmPassword !== f.password) e.confirmPassword = 'Passwords do not match';
  return e;
}

export default function Register() {
  const { register } = useAuth();
  const registrationEnabled = useRegistrationEnabled();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const errs = validate(form);
    setErrors(errs);
    setFormError('');
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password, confirmPassword: form.confirmPassword });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const { message, fields, status } = parseError(err);
      if (status === 409) setErrors({ email: message });
      else if (Object.keys(fields).length) setErrors(fields);
      else setFormError(message);
    } finally {
      setBusy(false);
    }
  }

  const pw = (key, label, ac) => (
    <Field label={label} error={errors[key]} hint={key === 'password' ? 'At least 8 characters, with letters and numbers' : undefined}>
      {(p) => (
        <div className="relative">
          <input {...p} type={show ? 'text' : 'password'} autoComplete={ac} className={`input pr-11 ${errors[key] ? 'input-error' : ''}`} value={form[key]} onChange={set(key)} />
          {key === 'password' && (
            <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700" aria-label={show ? 'Hide passwords' : 'Show passwords'}>
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          )}
        </div>
      )}
    </Field>
  );

  if (!registrationEnabled) {
    return (
      <AuthShell title="Registration is closed" subtitle="Accounts are created by an administrator." footer={<Link to="/login" className="font-semibold text-brand-700 hover:underline">Back to log in</Link>}>
        <p className="text-sm text-slate-600">Ask your administrator to add you as a member, then log in with the email and password they give you.</p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Create your account" subtitle="Join your household's shared meal ledger." footer={<>Already registered? <Link to="/login" className="font-semibold text-brand-700 hover:underline">Log in</Link></>}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <div role="alert" className="rounded-xl border border-red-200 bg-payable-soft px-3.5 py-2.5 text-sm text-payable">{formError}</div>}
        <Field label="Full name" error={errors.name}>
          {(p) => <input {...p} autoComplete="name" className={`input ${errors.name ? 'input-error' : ''}`} value={form.name} onChange={set('name')} placeholder="Rahim Uddin" />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => <input {...p} type="email" autoComplete="email" className={`input ${errors.email ? 'input-error' : ''}`} value={form.email} onChange={set('email')} placeholder="you@example.com" />}
        </Field>
        {pw('password', 'Password', 'new-password')}
        {pw('confirmPassword', 'Confirm password', 'new-password')}
        <button className="btn-primary w-full" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Create account
        </button>
      </form>
    </AuthShell>
  );
}
