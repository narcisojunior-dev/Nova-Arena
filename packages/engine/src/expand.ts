import type { Entrant, QualifiedEntrant } from './types';

/** Jogador de um squad classificado, na ordem em que entra na próxima fase. */
export interface RosterPlayer {
  /** Identificação estável do jogador dentro do squad (usuário ou convidado). */
  key: string;
  name: string;
}

/** Elenco (titulares) de um squad classificado. Squad sem elenco conhecido continua como um participante só. */
export type RosterOf = (entrantId: string) => RosterPlayer[] | undefined;

/**
 * Fase em outro modo de jogo (RN-19): os squads classificados viram seus jogadores. A ordem segue a
 * classificação do squad (1º colocado primeiro) e, dentro do squad, a ordem do elenco; a seed de cada
 * jogador é a posição nessa lista. `idOf` dá o id do novo participante — o mesmo squad e jogador sempre
 * geram o mesmo id, para a prévia e a confirmação do avanço enxergarem os mesmos participantes.
 */
export function expandToPlayers(
  qualified: readonly QualifiedEntrant[],
  rosterOf: RosterOf,
  idOf: (entrantId: string, playerKey: string) => string,
  label: (playerName: string, squadName: string) => string = (player, squad) => `${player} (${squad})`,
): Entrant[] {
  const out: Entrant[] = [];
  for (const squad of [...qualified].sort((a, b) => a.seed - b.seed)) {
    const players = rosterOf(squad.entrantId);
    if (!players || players.length === 0) {
      out.push({ id: squad.entrantId, name: squad.name, seed: out.length + 1 });
      continue;
    }
    for (const player of players) {
      out.push({ id: idOf(squad.entrantId, player.key), name: label(player.name, squad.name), seed: out.length + 1 });
    }
  }
  return out;
}
