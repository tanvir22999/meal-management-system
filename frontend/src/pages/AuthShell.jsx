import { Link } from 'react-router-dom';
import { Brand } from '../components/ui.jsx';

export default function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-white to-brand-50/50 px-4 py-10">
      <Link to="/" className="mb-8" aria-label="Meal Management System home"><Brand size="lg" /></Link>
      <div className="card w-full max-w-md p-6 sm:p-8">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </div>
      <p className="mt-6 text-sm text-slate-500">{footer}</p>
    </div>
  );
}
