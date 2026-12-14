# Publicação do Cockpit v1 — validação, implantação e smoke tests (2026-12-13)

## Veredito: NOT READY (pacote validado; faltam passos do proprietário)

Bloqueios:
1. **Estado do banco de produção desconhecido.** Uma migration já falhou lá. Rodar `06_diagnostico_fase02.sql` e conferir o resultado antes de aplicar.
2. **Sem backup confirmado** (`../DEPLOY_CHECKLIST.md` §1).
3. **E-mails dos sócios** não informados para `07_conceder_acesso_executivo.sql`.
4. **Versão em produção presumida** como o commit `cb2173c`. Confirmar o SHA publicado no EasyPanel; se for outro, a análise de compatibilidade abaixo não vale.
5. **Nada commitado nem publicado** (depende de autorização).

Vira READY quando 1–4 estiverem resolvidos.

## Como foi validado
Postgres 17 + PostgREST 16.2 locais, com autenticação simulada e dados fictícios; app atual (`cb2173c`) e novo, ambos com `next build`/`next start`. **Não** foi usado Supabase real (GoTrue, Storage) nem a VPS.

| Verificação | Resultado |
|---|---|
| 114 migrations anteriores → dados de teste → 7 novas, uma a uma | OK; contagens e somas preservadas; diagnóstico 15/15 |
| Dependência de fixtures | Os stubs criam só o que o Supabase já fornece (papéis, `auth.users`, `auth.uid()`, grants, pgcrypto). Nenhuma função do projeto é criada por eles |
| Rollbacks (ordem inversa) | sem erro |
| Testes | 734 passam, 1 ignorado; typecheck, lint e build OK |
| Banco | 68 cenários, 0 falhas |
| `npm audit --omit=dev` | 0. Completo: 13 em dependências de desenvolvimento (1 crítica `cross-spawn`; altas `brace-expansion`, `undici`, `vite`) |

## Ordem das migrations e dependências
| # | Arquivo | Depende de |
|---|---|---|
| 1–5 | `20261210090000`, `20261211090000`, `…100000`, `…110000`, `…120000` | já podem estar aplicadas (ver diagnóstico) |
| 6 | `20261213100000` | pagamentos com `reversed_at` (já em produção) |
| 7 | `20261214100000` (sozinha, valor de enum) | — |
| 8 | `20261214100100` | 3 e 6 |
| 9 | `20261214100200` | contratos e recebíveis existentes |
| 10 | `20261214100300` | 8 |
| 11 | `20261214100400` | 8 |
| 12 | `20261215100000` | 8 e 11 |

## Compatibilidade e janela
- **Código atual + banco novo:** telas principais responderam para todos os papéis. Diferenças: a persistência de alertas na página de tráfego falha em silêncio (registrada no log); SALES e PRODUCTION passam a ver financeiro/contratos vazios. Jobs do código atual não foram testados contra o banco novo.
- **Código novo + banco antigo: não suportado** (ex.: `/contratos` responde 500 para SALES).
- **Portanto: migrations primeiro, deploy logo depois.** Indisponibilidade não é obrigatória, mas use uma janela curta fora do expediente, com os crons pausados.

## Passo a passo
1. Backup. Conferir o SHA em produção.
2. `04`, `05` e `06` de `supabase/maintenance/` (leitura). Se o `05` apontar cobranças duplicadas, tratar à parte: a migration não altera registros antigos.
3. Conferir papéis: `select name, email, role, active from public.profiles order by role;` — quem for SALES perde acesso ao financeiro.
4. Pausar crons. Aplicar só as linhas `false`, em ordem, uma por execução, parando no primeiro erro.
5. Rodar `06` de novo: 15 linhas `true`.
6. Editar os e-mails e rodar `07_conceder_acesso_executivo.sql` (idempotente; se algum e-mail não for de ADMIN ativo, nada é gravado). Conferir a lista retornada.
7. Deploy. Reativar os crons. Atribuir o papel PRODUCTION somente agora.

Variáveis de ambiente: nenhuma nova.

**Rollback:** preferir reimplantar a imagem anterior mantendo o banco novo. Reverter banco só se necessário, na ordem `rollback_20261215100000`, `…14100400`, `…14100300`, `…14_b13_b22`, `…13100000` (apaga metas, histórico de execuções e classificação interna).

## Acesso por papel (verificado direto na API, com RLS)
| Perfil | `/cockpit` | metas e estado dos jobs | fontes financeiras |
|---|---|---|---|
| Sócio (concessão) | sim | sim | conforme o papel |
| ADMIN sem concessão | redireciona | negado | **lê** (é o papel ADMIN, pelos módulos) |
| SALES | redireciona | negado | não lê |
| PRODUCTION | redireciona | negado | não lê; só clientes e produção |
| Desativado | sem acesso | negado | nada (só o próprio perfil) |
| Outra organização | só a própria | só a própria | nada da Qarvon |

A permissão executiva protege o Cockpit, as metas e os jobs — não restringe o que ADMIN já vê nos módulos.

## Regras confirmadas
- **Contas internas:** tráfego e produção funcionam sem contrato nem serviço (ADMIN e PRODUCTION criaram tarefas; telas do cliente e do tráfego abrem).
- **Renovação:** com o mês já pago pelo contrato anterior, o job não criou nova mensalidade; sem cobrança prévia, criou uma, e a segunda execução criou zero. Vale para "Mensalidade contratual"; um lançamento **manual** com outra descrição não é reconhecido.
- **Indicadores:** teste automatizado exige definição, fonte, período, atualização e motivo quando indisponível. Para dados internos, "atualizado" é o momento da leitura; no Meta, a coleta mais antiga do grupo.

## Metas no navegador
Criação, valor zero, período invertido, atualização após pagamento e arquivamento: OK. Escrita por ADMIN sem concessão e exclusão: negadas pelo banco. **Editar não existe**: arquive e crie outra.

## Mobile (375 px)
Menu compacto de ícones (com rótulo acessível) em todos os módulos; botão de recolher oculto no celular. `/financeiro`, `/crm/dashboard`, `/configuracoes` e `/agenda` rolam na horizontal dentro do conteúdo (a área útil aumentou em relação ao menu anterior de 240 px).

## Corrigido nesta validação
- Investimento aparecia como R$ 0,00 quando não havia coleta; agora é indisponível.
- Botão sem efeito no menu do celular.

## Smoke tests pós-deploy
- [ ] `GET /api/health` → 200.
- [ ] Sócio: menu "Cockpit", tela abre; filtros 7/30/90/mês.
- [ ] Caixa, MRR, a receber e vencidos iguais aos de `/financeiro`; leads iguais aos de `/crm/dashboard`.
- [ ] ADMIN sem concessão, SALES e PRODUCTION: `/cockpit` redireciona.
- [ ] Usuário desativado: `/sem-acesso`.
- [ ] Criar e arquivar uma meta de teste.
- [ ] `/clientes`, `/producao/todas`, `/trafego-pago`, `/contratos`, `/financeiro`, `/crm/pipeline`, `/agenda` abrem (SALES: resumo de contratos).
- [ ] `POST` dos três jobs → `success: true`; repetir o financeiro → 0 criados.
- [ ] Cockpit › Rotinas mostra "Em dia" após os jobs.
- [ ] Conta interna: criar e arquivar uma tarefa.
- [ ] `/agendar/[token]` em janela anônima.
- [ ] No celular: navegar por todos os itens do menu.
- [ ] Logs sem `cockpit: falha em`.
