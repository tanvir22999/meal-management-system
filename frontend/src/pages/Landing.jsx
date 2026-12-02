import { useRegistrationEnabled } from '../hooks/useRegistrationEnabled.js';
import { Link } from 'react-router-dom';
import { ClipboardCheck, ReceiptText, Users, Calculator } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Brand } from '../components/ui.jsx';

const FEATURES = [
  { icon: ClipboardCheck, title: 'Track meals', text: 'Lunch and dinner, one tap a day' },
  { icon: ReceiptText, title: 'Manage expenses & payments', text: 'Every taka logged and visible' },
  { icon: Users, title: 'View all users & history', text: 'Open books, month by month' },
  { icon: Calculator, title: 'Automatic calculations', text: 'Meal rate and balances, always current' },
];

function Plate() {
  return (
    <svg viewBox="0 0 400 400" className="h-full w-full" role="img" aria-label="A plate of rice with leaves">
      <circle cx="200" cy="200" r="190" fill="#CCFBF1" opacity="0.55" />
      <circle cx="200" cy="210" r="150" fill="#fff" />
      <circle cx="200" cy="210" r="150" fill="none" stroke="#99F6E4" strokeWidth="6" />
      <circle cx="200" cy="210" r="112" fill="#F0FDFA" stroke="#CCFBF1" strokeWidth="3" />
      <path d="M118 220c4-52 40-84 86-84s80 30 84 84c-26 22-58 30-86 30s-58-8-84-30z" fill="#fff" stroke="#E2E8F0" strokeWidth="2" />
      {[[160, 200], [190, 180], [220, 195], [250, 215], [175, 230], [210, 225], [140, 220], [235, 180], [200, 205]].map(([x, y], i) => (
        <ellipse key={i} cx={x} cy={y} rx="9" ry="4.5" fill="#F1F5F9" stroke="#E2E8F0" transform={`rotate(${(i * 37) % 90 - 45} ${x} ${y})`} />
      ))}
      <path d="M262 258c30-8 48-30 52-58-28 4-50 26-52 58z" fill="#0F766E" />
      <path d="M262 258c12-22 26-38 44-52" stroke="#115E59" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M92 268c-6-30 6-54 30-68 8 28 0 54-30 68z" fill="#14B8A6" />
      <circle cx="318" cy="150" r="26" fill="#0F172A" opacity="0.92" />
      <path d="M312 138v10a3 3 0 0 0 3 3v14M318 138v10M324 138v10a3 3 0 0 1-3 3" stroke="#fff" strokeWidth="2.4" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export default function Landing() {
  const { isAuthenticated, isAdmin } = useAuth();
  const registrationEnabled = useRegistrationEnabled();
  return (
    <div className="min-h-screen bg-gradient-to-b from-white to-brand-50/40">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Brand />
        <nav className="flex items-center gap-2" aria-label="Account">
          {isAuthenticated ? (
            <Link to={isAdmin ? '/admin' : '/dashboard'} className="btn-primary">Open dashboard</Link>
          ) : (
            <>
              <Link to="/login" className="btn-secondary">Login</Link>
              {registrationEnabled && <Link to="/register" className="btn-primary">Register</Link>}
            </>
          )}
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="grid items-center gap-8 py-10 md:grid-cols-2 md:py-16">
          <div>
            <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-navy sm:text-5xl">Meal Management System</h1>
            <p className="mt-5 max-w-md text-lg text-slate-600">
              Track meals, manage expenses, and keep your shared account in sync. Everyone in the house sees the same numbers.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to={isAuthenticated ? '/dashboard' : registrationEnabled ? '/register' : '/login'} className="btn-primary px-6">{!isAuthenticated && !registrationEnabled ? 'Log in' : 'Get started'}</Link>
              {!isAuthenticated && registrationEnabled && <Link to="/login" className="btn-secondary px-6">I already have an account</Link>}
            </div>
          </div>
          <div className="mx-auto aspect-square w-full max-w-sm md:max-w-md"><Plate /></div>
        </section>

        <section aria-label="Features" className="grid grid-cols-1 gap-4 pb-16 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="card p-5">
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700"><Icon className="h-5 w-5" aria-hidden /></span>
              <h2 className="text-base font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-slate-500">{text}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
