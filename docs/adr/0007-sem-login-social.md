# ADR-0007 — Sem login com Google e Discord

- **Status:** aceita
- **Data:** 2026-11-30
- **Origem:** decisão do negócio: a plataforma não vai usar login social.

## Decisão

- Entrar e criar conta é **só com e-mail e senha** (com verificação de e-mail e 2FA opcional).
- Removidos: rotas `GET /auth/oauth/:provider` (+ `/callback`), `GET|DELETE /me/oauth…` e `POST /me/password` (primeira
  senha de conta social), o módulo `arctic`, as variáveis `GOOGLE_*` e `DISCORD_CLIENT_*`, os botões "Entrar com
  Google/Discord" e a seção "Jeitos de entrar" de Minha conta → Segurança.
- **Mantido:** a tabela `oauth_accounts` e o `OAuthProvider` no banco (sem migration destrutiva; o export de dados do
  titular continua incluindo vínculos antigos, LGPD).

## Consequências

- O bot do Discord da organização identifica quem chama um comando por `oauth_accounts` (`provider = discord`). Sem o
  login com Discord, **ninguém consegue criar esse vínculo**: o bot só atende quem já o tinha. O módulo continua
  desligado sem `DISCORD_APP_ID`, `DISCORD_PUBLIC_KEY` e `DISCORD_BOT_TOKEN`. Para usá-lo, é preciso um novo jeito de
  vincular (ex.: um código gerado em Minha conta).
- Contas criadas só por Google/Discord (se existirem) ficam sem senha e precisam do "Esqueci a senha" para entrar.
