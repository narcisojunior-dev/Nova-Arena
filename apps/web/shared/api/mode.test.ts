import { describe, expect, it } from 'vitest';
import { isModuleMocked } from './mode';

describe('módulos simulados', () => {
  it('all simula tudo, none nada, lista só os citados', () => {
    expect(isModuleMocked('auth', 'all')).toBe(true);
    expect(isModuleMocked('auth', 'none')).toBe(false);
    expect(isModuleMocked('auth', 'games, auth')).toBe(true);
    expect(isModuleMocked('auth', 'games')).toBe(false);
  });
});
