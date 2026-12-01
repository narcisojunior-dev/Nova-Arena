'use client';

import { Check } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useT } from '@/shared/i18n/react';
import { getPalette, setPalette, type Palette } from '@/shared/theme/theme';
import { messages } from './messages';

function subscribe(cb: () => void) {
  window.addEventListener('nova-palette', cb);
  return () => window.removeEventListener('nova-palette', cb);
}

/** Cor atual do tema (verde ou azul), lida do <html> e atualizada quando ela muda. */
export function usePalette(): Palette {
  return useSyncExternalStore(subscribe, getPalette, () => 'green');
}

/** Troca a cor de marca do sistema (verde ou azul). Só aparece para quem administra a plataforma. */
export function PaletteSection() {
  const t = useT(messages, 'PaletteSection');
  const current = usePalette();
  const options: { value: Palette; label: string }[] = [
    { value: 'green', label: t('verde') },
    { value: 'blue', label: t('azul') },
  ];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted">{t('descricao')}</p>
      <div role="radiogroup" aria-label={t('legenda')} className="grid grid-cols-2 gap-3">
        {options.map((option) => {
          const selected = current === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setPalette(option.value)}
              data-preview={option.value}
              className={`flex min-h-11 items-center gap-3 rounded-md border p-3 text-left text-sm font-semibold hover:bg-neutral-soft ${selected ? 'border-accent bg-accent-soft text-accent-soft-text' : 'border-border-strong'}`}
            >
              {/* A amostra usa tokens fixos (tokens.css), para mostrar a cor da opção mesmo com a outra em uso. */}
              <span className="size-8 shrink-0 rounded-full" style={{ backgroundImage: `var(--swatch-${option.value})` }} aria-hidden />
              <span className="flex-1">{option.label}</span>
              {selected && (
                <span className="flex items-center gap-1 text-xs font-medium">
                  <Check className="size-4" aria-hidden />
                  {t('emUso')}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
