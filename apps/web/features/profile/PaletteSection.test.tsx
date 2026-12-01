import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { PALETTE_STORAGE_KEY } from '@/shared/theme/theme';
import { PaletteSection } from './PaletteSection';

afterEach(() => {
  delete document.documentElement.dataset.palette;
  localStorage.clear();
});

describe('PaletteSection', () => {
  it('começa no verde e troca para o azul, salvando a escolha', async () => {
    render(<PaletteSection />);
    expect(screen.getByRole('radio', { name: /Verde/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Azul/ })).not.toBeChecked();

    await userEvent.click(screen.getByRole('radio', { name: /Azul/ }));
    expect(document.documentElement.dataset.palette).toBe('blue');
    expect(localStorage.getItem(PALETTE_STORAGE_KEY)).toBe('blue');
    expect(screen.getByRole('radio', { name: /Azul/ })).toBeChecked();
    // Status com texto, não só com a cor.
    expect(screen.getByText('Em uso')).toBeInTheDocument();
  });

  it('volta ao verde e esquece a escolha', async () => {
    document.documentElement.dataset.palette = 'blue';
    localStorage.setItem(PALETTE_STORAGE_KEY, 'blue');
    render(<PaletteSection />);
    expect(screen.getByRole('radio', { name: /Azul/ })).toBeChecked();

    await userEvent.click(screen.getByRole('radio', { name: /Verde/ }));
    expect(document.documentElement.dataset.palette).toBeUndefined();
    expect(localStorage.getItem(PALETTE_STORAGE_KEY)).toBeNull();
  });
});
