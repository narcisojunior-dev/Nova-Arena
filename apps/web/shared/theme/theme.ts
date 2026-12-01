export type Theme = 'light' | 'dark';
export const THEME_STORAGE_KEY = 'nova-theme';

/** Cor de marca da interface (tokens.css, `data-palette`). Independe do claro/escuro. Verde é o padrão. */
export type Palette = 'green' | 'blue';
export const PALETTE_STORAGE_KEY = 'nova-palette';

/**
 * Roda antes da primeira pintura (script inline no <head>) para não piscar o tema errado.
 * Preferência salva > preferência do sistema.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t!=='light'&&t!=='dark'){t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t;if(localStorage.getItem('${PALETTE_STORAGE_KEY}')==='blue')document.documentElement.dataset.palette='blue'}catch(e){document.documentElement.dataset.theme='light'}})()`;

export function getTheme(): Theme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function setTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Sem armazenamento (modo privado): o tema vale só para esta página.
  }
  window.dispatchEvent(new CustomEvent('nova-theme', { detail: theme }));
}

export function getPalette(): Palette {
  if (typeof document === 'undefined') return 'green';
  return document.documentElement.dataset.palette === 'blue' ? 'blue' : 'green';
}

export function setPalette(palette: Palette): void {
  if (palette === 'blue') document.documentElement.dataset.palette = 'blue';
  else delete document.documentElement.dataset.palette;
  try {
    if (palette === 'blue') localStorage.setItem(PALETTE_STORAGE_KEY, 'blue');
    else localStorage.removeItem(PALETTE_STORAGE_KEY);
  } catch {
    // Sem armazenamento (modo privado): a cor vale só para esta página.
  }
  window.dispatchEvent(new CustomEvent('nova-palette', { detail: palette }));
}
