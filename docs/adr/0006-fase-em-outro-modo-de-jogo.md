# ADR-0006 — Fase em outro modo de jogo: squads classificados viram jogadores

- **Status:** aceita
- **Data:** 2026-11-30
- **Origem:** primeiro campeonato real: squads em Battle Royale (3 por kill, 5 pelo Booyah) e, depois, os melhores
  jogando no modo Solo, tudo no mesmo campeonato.

## Contexto

Um campeonato tem **um** modo de jogo e quem joga cada fase é uma **inscrição**. Para os jogadores dos squads
classificados jogarem sozinhos, a opção era criar outro campeonato e levar os jogadores à mão. Todo o resto (partidas,
tabela, resultados, pódio) já é escrito em cima de `registrationId`.

## Alternativas

1. **Participante = jogador em todo o modelo** (`MatchParticipant.playerId`, `Standing.playerId`…): correto no longo
   prazo, mas mexe em partidas, tabela, resultados, telas e API simulada de uma vez. Descartada para esta entrega.
2. **Campeonato novo encadeado:** sem mudança de código, mas a organização exporta e reinscreve os jogadores.
   Descartada: é exatamente o trabalho que se queria evitar.
3. **Inscrição de fase por jogador (escolhida):** cada titular classificado ganha uma `Registration` de status
   `STAGE_ENTRANT`, ligada ao squad. O motor, as partidas, a tabela e o pódio não mudam.

## Decisão

- `StageConfig.gameModeId` (JSON, sem migration de `stages`): modo da fase; nulo = o do campeonato. Validado em
  `@nova/schemas` (só individual a partir da 2ª fase; formato, sala e pontuação seguem o modo da fase).
- `Registration.parentRegistrationId` e `RegistrationStatus.STAGE_ENTRANT` (migration `20261130120000`).
- `expandToPlayers` (`@nova/engine`) troca os squads classificados pelos titulares; os ids são determinísticos
  (SHA-1 de squad + jogador), então a prévia e a confirmação do avanço coincidem e repetir é idempotente.
- Isolamento: `STAGE_ENTRANT` fica de fora de vagas, listas, "Minhas inscrições", exportações e contagens. As telas e a
  API simulada seguem a mesma regra.

## Consequências

- Os pontos, a tabela e o pódio da fase individual são por jogador, calculados no servidor (RN-01).
- Quem joga a fase individual ainda **não** faz check-in, não envia resultado nem usa o chat da partida, e não entra no
  histórico/rating do perfil: as consultas dessas áreas olham só inscrições do campeonato. A organização lança os
  resultados. Ligar essas áreas é trabalho futuro (a inscrição de fase já tem `userId` para isso).
- Qualquer consulta nova de inscrições do campeonato precisa excluir `STAGE_ENTRANT` (ou escolher conscientemente
  incluí-lo, como faz `namesFor`).
