import { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Pencil, Power, Search, Trash2, UserPlus, Users, UserRound } from 'lucide-react';
import api, { parseError } from '../../api/client.js';
import { useApi } from '../../hooks/useApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Avatar, ConfirmModal, EmptyState, ErrorState, Field, Modal, PageHeader, StatusBadge } from '../../components/ui.jsx';
import { TableSkeleton, Skeleton } from '../../components/Skeleton.jsx';
import Pagination from '../../components/Pagination.jsx';
import { dateLabel, int, money, rate } from '../../utils/format.js';

const PAGE_SIZE = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function RoleBadge({ role }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${role === 'ADMIN' ? 'bg-navy text-white ring-navy' : 'bg-slate-100 text-slate-600 ring-slate-300/40'}`}>
      {role === 'ADMIN' ? 'Admin' : 'Member'}
    </span>
  );
}

function ActiveBadge({ active }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${active ? 'bg-receivable-soft text-receivable ring-receivable/20' : 'bg-amber-50 text-amber-700 ring-amber-200'}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-receivable' : 'bg-amber-500'}`} aria-hidden />
      {active ? 'Active' : 'Inactive'}
    </span>
  );
}

function IconBtn({ label, onClick, disabled, danger, children }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label}
      className={`rounded-lg p-2 transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${danger ? 'text-slate-500 hover:bg-payable-soft hover:text-payable' : 'text-slate-500 hover:bg-slate-100 hover:text-navy'}`}>
      {children}
    </button>
  );
}

function PasswordInput({ p, value, onChange, error, autoComplete = 'new-password' }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input {...p} type={show ? 'text' : 'password'} autoComplete={autoComplete} className={`input pr-11 ${error ? 'input-error' : ''}`} value={value} onChange={onChange} />
      <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-slate-700" aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function pwError(pw) {
  if (pw.length < 8) return 'At least 8 characters.';
  if (pw.length > 72) return '72 characters or fewer.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use at least one letter and one number.';
  return '';
}

/** Create or edit a member. New members are always created with the MEMBER role by the server. */
function MemberFormModal({ member, onClose, onSaved }) {
  const toast = useToast();
  const editing = Boolean(member);
  const [form, setForm] = useState({ name: member?.name ?? '', email: member?.email ?? '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (form.name.trim().length < 2) errs.name = 'Enter the full name (2+ characters).';
    if (!EMAIL_RE.test(form.email.trim())) errs.email = 'Enter a valid email address.';
    if (!editing && pwError(form.password)) errs.password = pwError(form.password);
    setErrors(errs);
    setFormError('');
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const body = { name: form.name.trim(), email: form.email.trim() };
      const res = editing ? await api.put(`/admin/members/${member.id}`, body) : await api.post('/admin/members', { ...body, password: form.password });
      toast.success(res.data.message);
      onSaved();
    } catch (err) {
      const { message, fields } = parseError(err);
      setErrors(fields || {});
      setFormError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={editing ? 'Edit member' : 'Add member'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        {formError && <div role="alert" className="rounded-xl border border-red-200 bg-payable-soft px-3.5 py-2.5 text-sm text-payable">{formError}</div>}
        <Field label="Full name" error={errors.name}>{(p) => <input {...p} className={`input ${errors.name ? 'input-error' : ''}`} value={form.name} onChange={set('name')} autoComplete="off" />}</Field>
        <Field label="Email" error={errors.email}>{(p) => <input {...p} type="email" className={`input ${errors.email ? 'input-error' : ''}`} value={form.email} onChange={set('email')} autoComplete="off" />}</Field>
        {!editing && (
          <Field label="Temporary password" error={errors.password} hint="At least 8 characters, with letters and numbers. Share it securely.">
            {(p) => <PasswordInput p={p} value={form.password} onChange={set('password')} error={errors.password} />}
          </Field>
        )}
        {!editing && <p className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-500">New accounts always receive the <strong>Member</strong> role.</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {editing ? 'Save changes' : 'Create member'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PasswordModal({ member, onClose }) {
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const local = pwError(pw);
    if (local) return setError(local);
    setBusy(true);
    try {
      const res = await api.patch(`/admin/members/${member.id}/password`, { password: pw });
      toast.success(res.data.message);
      onClose();
    } catch (err) {
      const { message, fields } = parseError(err);
      setError(fields?.password || message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Reset password · ${member.name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="New password" error={error} hint="The member is signed out everywhere and must use this password next time.">
          {(p) => <PasswordInput p={p} value={pw} error={error} onChange={(e) => { setPw(e.target.value); setError(''); }} />}
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            Reset password
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DetailModal({ id, onClose }) {
  const { data, loading, error } = useApi(() => api.get(`/admin/members/${id}`).then((r) => r.data), [id]);
  const m = data?.member;
  const L = data?.lifetime;
  const S = data?.currentMonth?.standing;
  return (
    <Modal title="Member details" onClose={onClose}>
      {error ? (
        <p role="alert" className="text-sm text-payable">{error}</p>
      ) : loading || !data ? (
        <div className="space-y-3" role="status" aria-label="Loading"><Skeleton className="h-12 w-full" /><Skeleton className="h-24 w-full" /><Skeleton className="h-20 w-full" /></div>
      ) : (
        <div className="space-y-5">
          <div className="flex items-center gap-3">
            <Avatar name={m.name} highlight />
            <div className="min-w-0">
              <p className="truncate font-semibold text-navy">{m.name}</p>
              <p className="truncate text-sm text-slate-500">{m.email}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2"><RoleBadge role={m.role} /><ActiveBadge active={m.isActive} /><span className="text-xs text-slate-500 self-center">Joined {dateLabel(m.createdAt.slice(0, 10))}</span></div>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">All time</h3>
            <dl className="num grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">Meals</dt><dd className="font-semibold text-navy">{int(L.meals)} <span className="text-xs font-normal text-slate-400">({L.lunch} lunch · {L.dinner} dinner)</span></dd></div>
              <div className="rounded-xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">Expenses recorded</dt><dd className="font-semibold text-navy">{money(L.expenses)} <span className="text-xs font-normal text-slate-400">({L.expenseEntries})</span></dd></div>
              <div className="col-span-2 rounded-xl bg-slate-50 p-3"><dt className="text-xs text-slate-500">Payments made</dt><dd className="font-semibold text-navy">{money(L.payments)} <span className="text-xs font-normal text-slate-400">({L.paymentEntries})</span></dd></div>
            </dl>
          </section>

          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">This month · rate {rate(data.currentMonth.mealRate)}</h3>
            {S ? (
              <div className="num flex items-center justify-between rounded-xl border border-slate-100 p-3 text-sm">
                <div className="space-y-0.5 text-slate-600">
                  <p>{int(S.meals)} meals · cost {money(S.mealCost)}</p>
                  <p>Paid {money(S.paid)} · expenses {money(S.expenses)}</p>
                </div>
                <div className="text-right"><p className="font-bold text-navy">{money(String(S.balance).replace('-', ''))}</p><StatusBadge status={S.status} /></div>
              </div>
            ) : <p className="text-sm text-slate-500">Not part of this month's ledger.</p>}
          </section>

          {(data.recentExpenses.length > 0 || data.recentPayments.length > 0) && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent activity</h3>
              <ul className="num divide-y divide-slate-100 text-sm">
                {data.recentExpenses.map((e) => <li key={`e${e.id}`} className="flex justify-between gap-3 py-1.5"><span className="truncate text-slate-600">{dateLabel(e.date)} · {e.description}</span><span className="font-medium text-navy">{money(e.amount)}</span></li>)}
                {data.recentPayments.map((p) => <li key={`p${p.id}`} className="flex justify-between gap-3 py-1.5"><span className="text-slate-600">{dateLabel(p.date)} · Payment</span><span className="font-medium text-receivable">{money(p.amount)}</span></li>)}
              </ul>
            </section>
          )}
        </div>
      )}
    </Modal>
  );
}

export default function AdminMembers() {
  const { user } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null); // { type: 'create'|'edit'|'password'|'detail'|'status'|'delete', member? }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { setDebouncedQ(q.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const { data, loading, error, reload, refetch } = useApi(
    () => api.get('/admin/members', { params: { q: debouncedQ || undefined, status: status === 'all' ? undefined : status, page, pageSize: PAGE_SIZE, sort: 'createdAt', order: 'desc' } }).then((r) => r.data),
    [debouncedQ, status, page]
  );

  const close = () => setModal(null);
  const saved = () => { close(); reload(); };

  async function run(action, successFallback) {
    setBusy(true);
    try {
      const res = await action();
      toast.success(res?.data?.message || successFallback);
      close();
      reload();
    } catch (err) {
      toast.error(parseError(err).message);
      close();
    } finally {
      setBusy(false);
    }
  }

  const members = data?.members ?? [];
  const pg = data?.pagination;

  const actions = (m) => {
    const self = m.id === user.id;
    const otherAdmin = m.role === 'ADMIN' && !self;
    return (
      <div className="flex items-center justify-end gap-0.5">
        <IconBtn label="View details" onClick={() => setModal({ type: 'detail', member: m })}><UserRound className="h-4 w-4" /></IconBtn>
        {!otherAdmin && <IconBtn label="Edit member" onClick={() => setModal({ type: 'edit', member: m })}><Pencil className="h-4 w-4" /></IconBtn>}
        {!otherAdmin && <IconBtn label="Reset password" onClick={() => setModal({ type: 'password', member: m })}><KeyRound className="h-4 w-4" /></IconBtn>}
        <IconBtn label={m.isActive ? 'Deactivate' : 'Activate'} onClick={() => setModal({ type: 'status', member: m })}><Power className={`h-4 w-4 ${m.isActive ? '' : 'text-receivable'}`} /></IconBtn>
        <IconBtn danger label={self ? 'You cannot delete yourself' : m.hasRecords ? 'Has financial history - deactivate instead' : 'Delete member'} disabled={self || m.hasRecords} onClick={() => setModal({ type: 'delete', member: m })}><Trash2 className="h-4 w-4" /></IconBtn>
      </div>
    );
  };

  const nameCell = (m) => (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={m.name} size="sm" highlight={m.id === user.id} />
      <div className="min-w-0">
        <p className="truncate font-medium text-navy">{m.name}{m.id === user.id && <span className="ml-2 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">YOU</span>}</p>
        <p className="truncate text-xs text-slate-500 md:hidden">{m.email}</p>
      </div>
    </div>
  );

  return (
    <>
      <PageHeader icon={Users} title="Members" subtitle="Create accounts, manage access and reset passwords">
        <button className="btn-primary" onClick={() => setModal({ type: 'create' })}><UserPlus className="h-4 w-4" aria-hidden />Add member</button>
      </PageHeader>

      <div className="card overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input type="search" className="input pl-10" placeholder="Search by name or email…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search members" maxLength={100} />
          </div>
          <select className="input sm:w-44" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Filter by status">
            <option value="all">All statuses</option>
            <option value="active">Active only</option>
            <option value="inactive">Inactive only</option>
          </select>
        </div>

        {error ? (
          <div className="p-4"><ErrorState message={error} onRetry={refetch} /></div>
        ) : loading || !data ? (
          <TableSkeleton />
        ) : members.length === 0 ? (
          <EmptyState icon={Users} title={debouncedQ || status !== 'all' ? 'No members match your filters' : 'No members yet'} hint={debouncedQ || status !== 'all' ? 'Try a different search or clear the status filter.' : 'Add the first member to get started.'} />
        ) : (
          <>
            <div className="hidden md:block">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr><th className="px-4 py-3">Member</th><th className="px-4 py-3">Email</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Joined</th><th className="px-4 py-3 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">{nameCell(m)}</td>
                      <td className="max-w-[240px] truncate px-4 py-3 text-slate-600">{m.email}</td>
                      <td className="px-4 py-3"><RoleBadge role={m.role} /></td>
                      <td className="px-4 py-3"><ActiveBadge active={m.isActive} /></td>
                      <td className="num px-4 py-3 text-slate-500">{dateLabel(m.createdAt.slice(0, 10))}</td>
                      <td className="px-4 py-2">{actions(m)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-slate-100 md:hidden">
              {members.map((m) => (
                <li key={m.id} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-3">{nameCell(m)}<div className="flex shrink-0 flex-col items-end gap-1"><RoleBadge role={m.role} /><ActiveBadge active={m.isActive} /></div></div>
                  {actions(m)}
                </li>
              ))}
            </ul>
            <Pagination page={pg.page} totalPages={pg.totalPages} total={pg.total} pageSize={pg.pageSize} onPage={setPage} />
          </>
        )}
      </div>

      {(modal?.type === 'create' || modal?.type === 'edit') && <MemberFormModal member={modal.type === 'edit' ? modal.member : null} onClose={close} onSaved={saved} />}
      {modal?.type === 'password' && <PasswordModal member={modal.member} onClose={close} />}
      {modal?.type === 'detail' && <DetailModal id={modal.member.id} onClose={close} />}
      {modal?.type === 'status' && (
        <ConfirmModal
          title={modal.member.isActive ? 'Deactivate member?' : 'Activate member?'}
          confirmLabel={modal.member.isActive ? 'Deactivate' : 'Activate'}
          busy={busy}
          onClose={close}
          message={modal.member.isActive
            ? `${modal.member.name} will be signed out and unable to log in. Their meals, expenses and payments are kept.${modal.member.id === user.id ? ' This is YOUR account - you will lose admin access.' : ''}`
            : `${modal.member.name} will be able to log in again.`}
          onConfirm={() => run(() => api.patch(`/admin/members/${modal.member.id}/status`, { isActive: !modal.member.isActive }), 'Status updated.')}
        />
      )}
      {modal?.type === 'delete' && (
        <ConfirmModal
          title="Delete member?"
          confirmLabel="Delete permanently"
          busy={busy}
          onClose={close}
          message={`Permanently delete ${modal.member.name} (${modal.member.email})? This cannot be undone. Members with any financial history cannot be deleted.`}
          onConfirm={() => run(() => api.delete(`/admin/members/${modal.member.id}`), 'Member deleted.')}
        />
      )}
    </>
  );
}
