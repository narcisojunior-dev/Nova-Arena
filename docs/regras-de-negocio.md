# Nova Arena — Regras de negócio complementares

Regras que o PRD cita sem definir. Este documento é anexo do PRD e vale como requisito. Issue de origem: #6.

Códigos `RN-06` em diante continuam a numeração do PRD §11.4.

---

## RN-06 — Cancelamento de inscrição, desistência e desclassificação

| Momento | Quem | O que acontece |
|---|---|---|
| Até a abertura do check-in (ou até a trava de elenco, o que vier primeiro) | Participante / capitão | **Cancelamento.** A vaga é liberada e o primeiro da lista de espera é promovido (RN-12). |
| Depois disso, antes de a fase 1 começar | Participante / capitão | **Desistência.** O organizador pode substituir por alguém da lista de espera até a chave ser confirmada. |
| Com a fase em andamento | Participante (desistência) ou staff (desclassificação) | Depende do formato — tabela abaixo. Nunca há substituição com a fase em andamento. |

### Efeito na fase em andamento, por formato

| Formato | Desistência | Desclassificação |
|---|---|---|
| `SINGLE_ELIM`, `DOUBLE_ELIM`, `TEAM_VS_TEAM` | A partida atual e as futuras viram **W.O.** para o adversário. Resultados passados ficam. | Igual. |
| `ROUND_ROBIN`, `GROUPS` (duelos) | Se jogou **menos da metade** das partidas: todos os resultados dele são **anulados** (saem da tabela). Se jogou metade ou mais: as restantes viram W.O. pelo placar configurado. | Todos os resultados são anulados e ele sai da tabela (RN-05). |
| `SWISS` | Sai dos pareamentos futuros. Resultados passados ficam. | Sai dos pareamentos; pontos zerados. |
| `BATTLE_ROYALE`, `GROUPS` (quedas) | Sai das quedas futuras. Os pontos já feitos ficam. | Pontos zerados e tabela reordenada (RN-05). |

Toda desistência e desclassificação exige motivo e gera registro de auditoria.

## RN-07 — Regerar a chave

- A chave de uma fase pode ser regerada enquanto **nenhuma partida da fase foi concluída**.
- Regerar descarta as partidas da fase, sorteia com **nova seed** (registrada) e gera auditoria com a seed antiga e a nova.
- Depois da primeira partida concluída a chave fica travada. Só um Admin destrava, e destravar exige motivo.

## RN-08 — Início da partida (`LIVE`)

- Partida **com horário**: passa para `CHECK_IN` quando a janela abre e para `LIVE` no horário marcado, se o check-in exigido foi feito. Quem não fez check-in leva W.O. (RN-04).
- Partida **sem horário**: o staff inicia manualmente.
- O staff pode lançar resultado em partida `SCHEDULED` ou `CHECK_IN` (a partida é considerada jogada).
- O staff pode iniciar antes do horário ou devolver para `SCHEDULED` enquanto não houver resultado.

## RN-09 — Organizador revogado, suspenso ou banido

| Estado do campeonato | O que acontece |
|---|---|
| Rascunho | Fica com o dono, somente leitura. |
| Publicado até Pausado | O **co-organizador mais antigo** da equipe do evento assume como responsável. Se não houver, o campeonato é **pausado** e entra na fila "Sem responsável" do Admin. |
| Finalizado / Arquivado | Continua visível, com o nome do organizador original. |

O Admin é notificado em todos os casos. A troca de responsável é auditada.

## RN-10 — Limites do organizador

- "Simultâneo" = campeonato nos estados **Publicado, Inscrições abertas, Inscrições fechadas, Check-in, Em andamento ou Pausado**. Rascunhos, cancelados, finalizados e arquivados não contam.
- Padrão: **3 simultâneos**; organizador verificado: **10**. O Admin pode alterar por organizador.
- "Jogos permitidos": lista vazia = todos os jogos ativos.
- O limite é conferido ao **publicar** (não ao criar o rascunho).

## RN-11 — Remoção de administradores

- Super Admins não podem ser removidos pela tela de papéis. A lista inicial de donos da plataforma é configurada pelo seed de produção (`SEED_SUPER_ADMIN_EMAILS`); eles administram o site inteiro e podem conceder papéis de Admin e Organizador.
- Um Admin pode remover outro Admin **mais novo** no papel que ele.
- Para remover um Admin **mais antigo**, o pedido fica pendente até o Super Admin aprovar (`AdminRemovalRequest`). Enquanto isso, o Admin alvo continua com acesso.
- A regra pode ser desligada pelo Super Admin nas configurações (`requireApprovalForSeniorAdminRemoval`, ligada por padrão).

## RN-12 — Lista de espera

- A promoção é automática, na ordem de entrada.
- **Squad promovido incompleto:** a vaga fica reservada, com a inscrição "Aguardando membros", por **24 horas** ou até o fechamento das inscrições (o que vier primeiro). Se não completar, a vaga passa para o próximo da lista e o squad volta ao fim dela.
- Com aprovação manual ligada, o promovido entra como "Aguardando aprovação".

## RN-13 — Mesclar contas duplicadas

- Só Admin, com motivo. É **irreversível**.
- A conta **destino** mantém e-mail, nick, senha, papéis e 2FA. Os papéis da conta de origem **não** são transferidos.
- São transferidos para o destino: inscrições, participações em squads (incluindo capitania), histórico de partidas, estatísticas, conquistas, denúncias e IDs de jogo (se houver conflito de ID para o mesmo jogo, vale o do destino).
- **Bloqueio:** se as duas contas estão inscritas no mesmo campeonato ativo (ou em squads diferentes nele), a mescla é recusada até o conflito ser resolvido.
- A conta de origem fica com status `MERGED`, sem login, e o nick dela fica reservado por 90 dias.

## RN-14 — Empate em duelo eliminatório

- Séries MD têm sempre número ímpar de jogos; a série não empata.
- Em um jogo isolado empatado, o resultado só é aceito com o **campo de desempate** do jogo preenchido:

| Jogo | Desempate |
|---|---|
| eFootball | Pênaltis (campo extra `penalties`) |
| Clash Royale | Não há empate válido: joga-se uma partida extra |
| 8 Ball Pool | Não há empate |
| Outros | Campo "vencedor do desempate" obrigatório |

- Em grupos e pontos corridos o empate é aceito quando o modelo de pontuação tem regra `OUTCOME` com valor para empate.

## RN-15 — Seguir campeonato ou jogo

- **Seguir campeonato:** o usuário recebe as notificações públicas do campeonato (comunicados, início, avanço de fase, campeão) e ele aparece em "Seguindo".
- **Seguir jogo:** o usuário é avisado quando um campeonato novo do jogo abre inscrições.
- Inscrever-se em um campeonato faz o participante segui-lo automaticamente.

## RN-16 — Reabrir inscrições e equipe por link

**Reabrir inscrições** (quando falta gente ou alguém desiste depois do fechamento):

- Vale de **Inscrições encerradas** para **Inscrições abertas**, pelo responsável, co-organizador ou Admin (moderador não).
- Só enquanto **nenhuma chave foi confirmada**. Uma prévia de chave já gerada fica como está; depois de fechar de novo, a organização sorteia outra vez para incluir quem entrou.
- Exige a **nova data de fechamento**, no futuro e antes do início do campeonato (fechar antes da hora grava a data de agora). A data de abertura original não muda.
- A lista de espera continua na mesma ordem. A reabertura é auditada com o motivo "Inscrições reabertas".

**Convite por link para a equipe do campeonato** (ORG-10):

- O responsável (ou o Admin) gera um link de **co-organizador** ou de **moderador**, com validade de 1 hora, 24 horas ou 7 dias e de 1 a 10 usos. O link completo só aparece na criação; dá para revogar a qualquer momento.
- Quem abre o link vê o campeonato e o papel antes de entrar na conta. Para aceitar: conta ativa e e-mail confirmado, não ser o responsável, não estar na equipe e **não estar inscrito** no campeonato (PRD §6, nota ³).
- Link expirado, revogado ou esgotado não muda nada. Quem criou o link é avisado quando alguém entra por ele.
- Quem entra na equipe sem ter o papel de organizador acha o campeonato em **Minha conta → Meus campeonatos → Campeonatos que eu ajudo a organizar**.

## RN-17 — Squad incompleto na inscrição

Decisão de 25/11/2026, para a inscrição de squad ter um passo só para os jogadores.

- O capitão inscreve o squad **antes de ele completar**. Só o excesso de jogadores (titulares + reservas do modo) barra a inscrição.
- Com vaga, a inscrição fica **Aguardando membros** com a vaga **reservada por 24 horas** ou até o fechamento das inscrições, o que vier primeiro — a mesma reserva do squad promovido da lista de espera (RN-12). Sem vaga, entra na lista de espera, como qualquer inscrição.
- Quem entra no squad pelo **link ou código de convite** já cai no elenco da inscrição **confirmado** (se tiver o ID do jogo; senão, entra e confirma depois de informar o ID). Membros que já estavam no squad recebem o aviso "Confirme sua participação", como antes.
- Ao chegar ao mínimo de confirmados, a inscrição vira **Confirmada** (ou **Aguardando aprovação**, com aprovação manual) e a reserva acaba.
- Reserva vencida sem completar: a vaga passa para o primeiro da lista de espera e o squad volta ao **fim da fila** (RN-12). Sem ninguém esperando e com as inscrições abertas, ele volta para a vaga com um novo prazo; com as inscrições fechadas, fica na lista de espera.
- Squad completo que só espera confirmações não tem reserva (comportamento anterior).

## RN-18 — Inscrito avulso e elenco sem conta

Decisão de 25/11/2026, para a organização conseguir montar um campeonato inteiro à mão.

**Inscrito avulso**

- A organização (responsável, co-organizador ou Admin; moderador não) cadastra um jogador ou um squad **sem conta na plataforma**, um por vez, sem planilha: nome, tag, contato e ID no jogo.
- Vale a regra da importação por planilha: depois de publicar e antes de o campeonato começar; entra **Confirmado** (sem aprovação manual nem ID do jogo exigido) ou, sem vaga, na lista de espera; com a lista desligada, é recusado. Nome repetido entre os inscritos ativos é recusado.
- O cadastro é auditado ("Inscrito adicionado pela organização").

**Elenco sem conta**

- Um squad criado pela organização (planilha ou cadastro avulso) tem um elenco de **jogadores sem conta**: só nome, ID no jogo (opcional) e se é reserva. O elenco de squads inscritos pelo capitão continua sendo escalado pelo apelido (PRD §12.1).
- O elenco segue o modo do campeonato: até `teamSize` titulares e `maxSubs` reservas (no Contra Squad 4v4 do Free Fire, 4 + 1). Nome ou ID repetido no mesmo elenco é recusado, e o mesmo ID no jogo não entra em dois squads ativos do campeonato.
- O elenco é **opcional** e não muda o status da inscrição: o squad sem conta continua Confirmado com o elenco incompleto.
- A organização coloca, corrige e tira jogadores enquanto o campeonato não terminou (como no elenco com conta). Toda mudança é auditada.
- Na planilha de importação, o campeonato por squad ganha as colunas `jogador_N` + `id_jogador_N` (titulares) e `reserva_N` + `id_reserva_N`. Linha com elenco fora do modo, repetido ou com ID que já joga por outro squad fica de fora, com o motivo.
- O público vê os nomes do elenco na página do campeonato; o **ID no jogo só aparece para a organização**.
- Jogador sem conta não faz check-in, não recebe aviso, não envia nem contesta resultado e não entra em kills por jogador, MVP, ranking nem histórico. Com check-in ligado e horário marcado, um squad sem conta leva W.O. automático se só o adversário fizer check-in (RN-04): em campeonato manual, desligue o check-in ou não marque horário.


## RN-19 — Fase em outro modo de jogo (squads viram jogadores)

Decisão de 30/11/2026, para um campeonato começar em squad e terminar com os melhores jogadores jogando sozinhos, **sem exportar jogadores nem criar outro campeonato**.

- A partir da **2ª fase**, a fase pode usar outro modo de jogo do mesmo jogo, escolhido em "Modo de jogo da fase" (`config.gameModeId`; vazio = o modo do campeonato). Só modos **individuais** (1 jogador) servem para quem veio de um squad; a 1ª fase sempre usa o modo do campeonato.
- No avanço, os **titulares** (jogadores com conta que confirmaram e convidados da organização) de cada squad classificado viram os participantes da fase individual. **Reservas não jogam.** Squad sem elenco conhecido (ou inscrição solo) segue como um participante só.
- Cada jogador ganha uma inscrição de fase (`STAGE_ENTRANT`, ligada à inscrição do squad por `parentRegistrationId`). Ela **não é inscrição do campeonato**: não ocupa vaga, não aparece na lista de inscritos, em "Minhas inscrições" nem nas contagens, e não entra no CSV.
- A prévia do avanço mostra os jogadores e **não grava nada**; confirmar o avanço grava as inscrições de fase com os mesmos ids da prévia (o mesmo squad e jogador geram sempre o mesmo id, então repetir o avanço não duplica).
- A tabela, os pontos (pelo modelo de pontuação da fase, no servidor) e o pódio da fase são **por jogador**: o nome aparece como `Jogador (Squad)`. O campeão do campeonato pode ser um jogador.
- Validação: a sala da fase individual aceita até o máximo do modo (ex.: 48 no Solo); a conta de "quantos a fase recebe" multiplica os squads classificados pelo tamanho do squad.
- **Limites desta versão:** jogadores da fase individual não fazem check-in, não enviam resultado nem usam o chat da partida; a organização lança os resultados. Eles não entram no histórico nem no rating do perfil.
