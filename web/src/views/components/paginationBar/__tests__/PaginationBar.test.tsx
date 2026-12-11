import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PaginationBar } from '..';

describe('PaginationBar', () => {
  it('affiche la plage exacte, désactive Précédent sur la page 1 et déclenche onPageChange', () => {
    const onPageChange = vi.fn();
    const onPageSizeChange = vi.fn();

    render(
      <PaginationBar
        pagination={{ page: 1, pageSize: 25, total: 60, totalPages: 3 }}
        itemLabel="entreprise(s)"
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    );

    expect(screen.getByText('1–25')).toBeInTheDocument();
    expect(screen.getByText('60')).toBeInTheDocument();
    expect(screen.getByLabelText('Première page')).toBeDisabled();
    expect(screen.getByLabelText('Page précédente')).toBeDisabled();
    expect(screen.getByLabelText('Page suivante')).toBeEnabled();

    fireEvent.click(screen.getByLabelText('Page suivante'));
    expect(onPageChange).toHaveBeenCalledWith(2);

    fireEvent.click(screen.getByLabelText('Dernière page'));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('désactive Suivant et Dernière page sur la dernière page', () => {
    render(
      <PaginationBar
        pagination={{ page: 3, pageSize: 25, total: 60, totalPages: 3 }}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
      />
    );

    expect(screen.getByText('51–60')).toBeInTheDocument();
    expect(screen.getByLabelText('Page suivante')).toBeDisabled();
    expect(screen.getByLabelText('Dernière page')).toBeDisabled();
    expect(screen.getByLabelText('Page précédente')).toBeEnabled();
  });
});
