import { useEffect, useState } from 'react';
import { Loader2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import api, { parseError } from '../api/client.js';
import { useApi } from '../hooks/useApi.js';
import { useMonth } from '../context/MonthContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Avatar, ConfirmModal, EmptyState, ErrorState, Field, Modal, PageHeader, ReadOnlyBanner, Spinner } from './ui.jsx';
import { dateLabel, defaultDateFor, money, monthLabel } from '../utils/format.js';

const AMOUNT_RE = /^\d{1,8}(\.\d{1,2})?$/;

function validate(values, withDescription) {
  const e = {};
  const amount = String(values.amount).trim();
  if (!AMOUNT_RE.test(amount) || Number(amount) <= 0) e.amount = 'Enter an amount greater than 0 (up to 2 decimals)';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date)) e.date = 'Choose a date';
  if (withDescription) {
    const d = values.description.trim();
    if (!d) e.description = 'Add a short description';
    else if (d.length > 255) e.description = 'Keep it under 255 characters';
  }
  return e;
}

function RecordForm({ cfg, values, setValues, errors, busy, onSubmit, submitLabel, minDate }) {
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <Field label="Amount (৳)" error={errors.amount}>
        {(p) => <input {...p} inputMode="decimal" autoComplete="off" className={`input num ${errors.amount ? 'input-error' : ''}`} value={values.amount} onChange={set('amount')} placeholder="0.00" />}
      </Field>
      {cfg.withDescription && (
        <Field label="Description" error={errors.description}>
          {(p) => <input {...p} maxLength={255} autoComplete="off" className={`input ${errors.description ? 'input-error' : ''}`} value={values.description} onChange={set('description')} placeholder="e.g. Rice & vegetables" />}
        </Field>
      )}
      <Field label={cfg.dateLabel} error={errors.date}>
        {(p) => <input {...p} type="date" min={minDate} className={`input num ${errors.date ? 'input-error' : ''}`} value={values.date} onChange={set('date')} />}
      </Field>
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
        {submitLabel}
      </button>
    </form>
  );
}

/** Shared page for expenses and payments: shared ledger view + own-record management. */
export default function RecordsPage({ cfg, topSlot, onMutated }) {
  const { month, currentMonth } = useMonth();
  const toast = useToast();
  const { user } = useAuth();
  const meId = user?.id;
  const minDate = `${currentMonth}-01`;
  const blank = () => ({ amount: '', description: '', date: defaultDateFor(month, currentMonth) });

  const [values, setValues] = useState(blank);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // { id, values }
  const [editErrors, setEditErrors] = useState({});
  const [deleting, setDeleting] = useState(null);

  const { data, loading, error, reload, refetch } = useApi(() => api.get(cfg.endpoint, { params: { month } }).then((r) => r.data), [month, cfg.endpoint]);

  useEffect(() => {
    setValues((v) => ({ ...v, date: defaultDateFor(month, currentMonth) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const records = data ? data[cfg.listKey] : [];
  const closed = data?.readOnly;

  async function afterWrite() {
    await reload();
    onMutated?.();
  }

  async function add(e) {
    e.preventDefault();
    const errs = validate(values, cfg.withDescription);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const body = { amount: values.amount.trim(), date: values.date, ...(cfg.withDescription ? { description: values.description.trim() } : {}) };
      await api.post(cfg.endpoint, body);
      toast.success(`${cfg.noun} added`);
      setValues((v) => ({ ...v, amount: '', description: '' }));
      await afterWrite();
    } catch (err) {
      const { message, fields } = parseError(err);
      setErrors(fields);
      toast.error(Object.keys(fields).length ? 'Please fix the highlighted fields' : message);
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    const errs = validate(editing.values, cfg.withDescription);
    setEditErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const v = editing.values;
      await api.put(`${cfg.endpoint}/${editing.id}`, { amount: v.amount.trim(), date: v.date, ...(cfg.withDescription ? { description: v.description.trim() } : {}) });
      toast.success(`${cfg.noun} updated`);
      setEditing(null);
      await afterWrite();
    } catch (err) {
      const { message, fields } = parseError(err);
      setEditErrors(fields);
      toast.error(Object.keys(fields).length ? 'Please fix the highlighted fields' : message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await api.delete(`${cfg.endpoint}/${deleting.id}`);
      toast.success(`${cfg.noun} deleted`);
      setDeleting(null);
      await afterWrite();
    } catch (err) {
      toast.error(parseError(err).message);
    } finally {
      setBusy(false);
    }
  }

  const startEdit = (r) => {
    setEditErrors({});
    setEditing({ id: r.id, values: { amount: r.amount, description: r.description || '', date: r.date } });
  };

  const actions = (r) =>
    r.userId === meId && !closed ? (
      <span className="inline-flex gap-1">
        <button className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-navy" onClick={() => startEdit(r)} aria-label={`Edit ${cfg.noun.toLowerCase()} of ${money(r.amount)}`}><Pencil className="h-4 w-4" /></button>
        <button className="rounded-lg p-2 text-slate-500 hover:bg-payable-soft hover:text-payable" onClick={() => setDeleting(r)} aria-label={`Delete ${cfg.noun.toLowerCase()} of ${money(r.amount)}`}><Trash2 className="h-4 w-4" /></button>
      </span>
    ) : null;

  const maxUser = data ? Math.max(1, ...data.perUser.map((u) => Number(u.total))) : 1;

  return (
    <>
      <PageHeader icon={cfg.icon} title={cfg.title} subtitle={cfg.subtitle(monthLabel(month))} />
      {topSlot}
      {loading && !data ? <Spinner /> : error && !data ? <ErrorState message={error} onRetry={refetch} /> : data && (
        <>
          {closed && <ReadOnlyBanner month={data.month} />}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-4">
              {!closed && (
                <section className="card p-5" aria-labelledby="add-title">
                  <h2 id="add-title" className="mb-4 text-base font-semibold">{cfg.formTitle}</h2>
                  <RecordForm cfg={cfg} values={values} setValues={setValues} errors={errors} busy={busy} onSubmit={add} submitLabel={cfg.addLabel} minDate={minDate} />
                </section>
              )}
              <section className="card p-5" aria-labelledby="per-user">
                <h2 id="per-user" className="mb-4 flex items-center gap-2 text-base font-semibold"><Users className="h-4 w-4 text-brand-700" aria-hidden />{cfg.perUserTitle}</h2>
                <ul className="space-y-3">
                  {data.perUser.map((u) => (
                    <li key={u.userId}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="flex items-center gap-2 text-navy"><Avatar name={u.name} size="sm" highlight={u.userId === meId} />{u.name}</span>
                        <span className="num font-semibold text-navy">{money(u.total)}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(Number(u.total) / maxUser) * 100}%` }} /></div>
                    </li>
                  ))}
                </ul>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-sm">
                  <span className="font-semibold text-navy">{cfg.totalLabel}</span>
                  <span className="num text-lg font-bold text-navy">{money(data.total)}</span>
                </div>
              </section>
            </div>

            <section className="card overflow-hidden lg:col-span-8" aria-labelledby="records-title">
              <div className="flex items-center justify-between px-5 py-4">
                <h2 id="records-title" className="text-base font-semibold">{cfg.recordsTitle}</h2>
                <span className="num text-sm text-slate-500">{data.count} {data.count === 1 ? 'record' : 'records'}</span>
              </div>
              {records.length === 0 ? (
                <EmptyState icon={cfg.icon} title={cfg.emptyTitle} hint={closed ? 'Nothing was recorded in this month.' : cfg.emptyHint} />
              ) : (
                <>
                  <table className="hidden w-full md:table">
                    <thead><tr><th className="th">Date</th>{cfg.withDescription && <th className="th">Description</th>}<th className="th">{cfg.byLabel}</th><th className="th text-right">Amount</th><th className="th w-24"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {records.map((r) => (
                        <tr key={r.id} className={r.userId === meId ? 'bg-brand-50/40' : ''}>
                          <td className="td num whitespace-nowrap text-slate-500">{dateLabel(r.date)}</td>
                          {cfg.withDescription && <td className="td text-navy">{r.description}</td>}
                          <td className="td"><span className="flex items-center gap-2"><Avatar name={r.userName} size="sm" highlight={r.userId === meId} />{r.userName}</span></td>
                          <td className="td num text-right font-semibold text-navy">{money(r.amount)}</td>
                          <td className="td text-right">{actions(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <ul className="divide-y divide-slate-100 md:hidden">
                    {records.map((r) => (
                      <li key={r.id} className={`flex items-start justify-between gap-3 p-4 ${r.userId === meId ? 'bg-brand-50/40' : ''}`}>
                        <div className="min-w-0">
                          {cfg.withDescription && <p className="truncate font-medium text-navy">{r.description}</p>}
                          <p className="text-sm text-slate-500">{r.userName} · {dateLabel(r.date)}</p>
                        </div>
                        <div className="text-right">
                          <p className="num font-semibold text-navy">{money(r.amount)}</p>
                          {actions(r)}
                        </div>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        </>
      )}

      {editing && (
        <Modal title={`Edit ${cfg.noun.toLowerCase()}`} onClose={() => !busy && setEditing(null)}>
          <RecordForm cfg={cfg} values={editing.values} setValues={(fn) => setEditing((s) => ({ ...s, values: typeof fn === 'function' ? fn(s.values) : fn }))} errors={editErrors} busy={busy} onSubmit={saveEdit} submitLabel="Save changes" minDate={minDate} />
        </Modal>
      )}
      {deleting && (
        <ConfirmModal title={`Delete ${cfg.noun.toLowerCase()}?`} message={`This removes the ${money(deleting.amount)} ${cfg.noun.toLowerCase()} from ${dateLabel(deleting.date)} and recalculates everyone's balance.`} busy={busy} onConfirm={remove} onClose={() => !busy && setDeleting(null)} />
      )}
    </>
  );
}
