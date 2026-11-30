import { describe, expect, it } from 'vitest';
import { expandToPlayers } from '../src/index';
import type { QualifiedEntrant } from '../src/index';

const q = (entrantId: string, name: string, seed: number): QualifiedEntrant => ({ entrantId, name, groupId: null, groupPosition: 1, overallPosition: seed, via: 'DIRECT', seed });
const roster: Record<string, { key: string; name: string }[]> = {
  a: [{ key: 'u1', name: 'Ana' }, { key: 'u2', name: 'Bia' }],
  b: [{ key: 'u3', name: 'Caio' }],
};
const idOf = (squad: string, key: string) => `${squad}:${key}`;

describe('expandToPlayers', () => {
  it('troca cada squad pelos seus jogadores, na ordem da classificação, com seeds seguidas', () => {
    const out = expandToPlayers([q('b', 'Squad B', 2), q('a', 'Squad A', 1)], (id) => roster[id], idOf);
    expect(out).toEqual([
      { id: 'a:u1', name: 'Ana (Squad A)', seed: 1 },
      { id: 'a:u2', name: 'Bia (Squad A)', seed: 2 },
      { id: 'b:u3', name: 'Caio (Squad B)', seed: 3 },
    ]);
  });
  it('é determinística: o mesmo squad e jogador geram o mesmo id', () => {
    const run = () => expandToPlayers([q('a', 'Squad A', 1)], (id) => roster[id], idOf).map((e) => e.id);
    expect(run()).toEqual(run());
  });
  it('squad sem elenco conhecido (ou inscrição solo) continua como um participante só', () => {
    const out = expandToPlayers([q('x', 'Solo X', 1), q('a', 'Squad A', 2)], (id) => roster[id], idOf);
    expect(out.map((e) => e.id)).toEqual(['x', 'a:u1', 'a:u2']);
    expect(out[0]).toEqual({ id: 'x', name: 'Solo X', seed: 1 });
  });
});
