import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LayoutDashboard, UtensilsCrossed, Receipt, Wallet, Users, CalendarClock, LogOut, Menu, X, ShieldCheck, UserCog, FileBarChart } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { MonthProvider, useMonth } from '../context/MonthContext.jsx';
import { Avatar, Brand } from './ui.jsx';
import MonthPicker from './MonthPicker.jsx';

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/meals', label: 'Daily Meals', icon: UtensilsCrossed },
  { to: '/expenses', label: 'Expenses', icon: Receipt },
  { to: '/payments', label: 'Payments', icon: Wallet },
  { to: '/users', label: 'All Users', icon: Users },
  { to: '/history', label: 'Monthly History', icon: CalendarClock },
];

const ADMIN_NAV = [
  { to: '/admin', label: 'Admin Dashboard', icon: ShieldCheck, end: true },
  { to: '/admin/members', label: 'Members', icon: UserCog },
  { to: '/admin/reports', label: 'Reports', icon: FileBarChart },
];

function Sidebar({ open, onClose }) {
  const { logout, isAdmin } = useAuth();
  const link = ({ isActive }) =>
    `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
      isActive ? 'bg-brand-600/90 text-white' : 'text-teal-50/75 hover:bg-white/10 hover:text-white'
    }`;

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-navy/50 lg:hidden" onClick={onClose} aria-hidden />}
      <aside
        id="sidebar"
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-sidebar px-4 py-5 transition-transform duration-200 lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Main navigation"
      >
        <div className="mb-8 flex items-center justify-between px-1">
          <Brand light />
          <button className="rounded-lg p-1.5 text-teal-50/70 hover:bg-white/10 lg:hidden" onClick={onClose} aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
          {isAdmin && (
            <>
              <p className="px-3.5 pb-1 pt-1 text-[11px] font-semibold uppercase tracking-wider text-teal-50/45">Administration</p>
              {ADMIN_NAV.map(({ to, label, icon: Icon, end }) => (
                <NavLink key={to} to={to} end={end} className={link}>
                  <Icon className="h-[18px] w-[18px]" aria-hidden />
                  {label}
                </NavLink>
              ))}
              <p className="px-3.5 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-teal-50/45">Meal management</p>
            </>
          )}
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={link}>
              <Icon className="h-[18px] w-[18px]" aria-hidden />
              {label}
            </NavLink>
          ))}
        </nav>
        <button onClick={logout} className="mt-4 flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-teal-50/75 hover:bg-white/10 hover:text-white">
          <LogOut className="h-[18px] w-[18px]" aria-hidden />
          Logout
        </button>
      </aside>
    </>
  );
}

function Topbar({ onMenu }) {
  const { user } = useAuth();
  const { month, setMonth, options, ready } = useMonth();
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 py-3 backdrop-blur sm:px-6 lg:px-8">
      <div className="flex items-center gap-3">
        <button className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden" onClick={onMenu} aria-label="Open menu" aria-controls="sidebar">
          <Menu className="h-5 w-5" />
        </button>
        {ready && <MonthPicker value={month} options={options} onChange={setMonth} />}
      </div>
      <div className="flex items-center gap-2.5">
        <div className="hidden text-right sm:block">
          <p className="text-sm font-semibold leading-tight text-navy">{user.name}{user.role === 'ADMIN' && <span className="ml-2 rounded bg-navy px-1.5 py-0.5 align-middle text-[10px] font-semibold text-white">ADMIN</span>}</p>
          <p className="max-w-[180px] truncate text-xs text-slate-500">{user.email}</p>
        </div>
        <Avatar name={user.name} highlight />
      </div>
    </header>
  );
}

function Shell() {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const { ready } = useMonth();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="min-h-screen lg:pl-64">
      <Sidebar open={open} onClose={() => setOpen(false)} />
      <Topbar onMenu={() => setOpen(true)} />
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">{ready && <Outlet />}</main>
    </div>
  );
}

export default function Layout() {
  return (
    <MonthProvider>
      <Shell />
    </MonthProvider>
  );
}
