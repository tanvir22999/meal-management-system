import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ page, totalPages, total, pageSize, onPage }) {
  if (!total) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm" aria-label="Pagination">
      <p className="num text-slate-500">
        Showing <strong className="text-navy">{from}–{to}</strong> of <strong className="text-navy">{total}</strong>
      </p>
      <div className="flex items-center gap-2">
        <button className="btn-secondary px-3" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">
          <ChevronLeft className="h-4 w-4" aria-hidden />
        </button>
        <span className="num min-w-[84px] text-center text-slate-600">Page {page} of {totalPages}</span>
        <button className="btn-secondary px-3" disabled={page >= totalPages} onClick={() => onPage(page + 1)} aria-label="Next page">
          <ChevronRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </nav>
  );
}
