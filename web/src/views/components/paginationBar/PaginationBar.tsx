import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import type { PaginationMeta } from '../../../utils/types';
import { AppSelect } from '../appSelect';
import './PaginationBar.scss';

interface PaginationBarProps {
  pagination: PaginationMeta;
  loading?: boolean;
  itemLabel?: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

const PAGE_SIZE_OPTIONS = [
  { value: '25', label: '25 / page' },
  { value: '50', label: '50 / page' },
  { value: '100', label: '100 / page' },
];

export function PaginationBar({
  pagination,
  loading = false,
  itemLabel = 'résultat(s)',
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const { page, pageSize, total, totalPages } = pagination;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);

  return (
    <div className="pagination-bar" role="navigation" aria-label="Pagination">
      <div className="pagination-info">
        <span>
          <strong>
            {from.toLocaleString('fr-FR')}–{to.toLocaleString('fr-FR')}
          </strong>{' '}
          sur <strong>{total.toLocaleString('fr-FR')}</strong> {itemLabel}
        </span>
        {loading && <span className="pagination-loading">Chargement…</span>}
      </div>

      <div className="pagination-controls">
        <AppSelect
          ariaLabel="Nombre d'éléments par page"
          size="sm"
          minWidth={112}
          value={String(pageSize)}
          options={PAGE_SIZE_OPTIONS}
          onChange={(val) => onPageSizeChange(Number(val))}
        />

        <div className="pagination-buttons">
          <button
            type="button"
            className="btn pagination-btn"
            disabled={page <= 1 || loading}
            aria-label="Première page"
            onClick={() => onPageChange(1)}
          >
            <ChevronsLeft size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn pagination-btn"
            disabled={page <= 1 || loading}
            aria-label="Page précédente"
            onClick={() => onPageChange(page - 1)}
          >
            <ChevronLeft size={14} aria-hidden="true" />
          </button>
          <span className="pagination-page-indicator">
            Page <strong>{page}</strong> / {totalPages}
          </span>
          <button
            type="button"
            className="btn pagination-btn"
            disabled={page >= totalPages || loading}
            aria-label="Page suivante"
            onClick={() => onPageChange(page + 1)}
          >
            <ChevronRight size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="btn pagination-btn"
            disabled={page >= totalPages || loading}
            aria-label="Dernière page"
            onClick={() => onPageChange(totalPages)}
          >
            <ChevronsRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
