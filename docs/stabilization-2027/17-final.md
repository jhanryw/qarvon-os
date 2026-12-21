# Entrega final das edições locais (working tree — sem commit, sem push, sem migration aplicada)

## 1. Correções realizadas nesta rodada
- **Tipagem:** `types/database.ts` ganhou `form_sessions`, `form_events`, `form_meta_events`, `public_form_versions`, `public_forms`, `booking_types`, `public_bookings`, `ad_budget_api_snapshots` e `ad_accounts.sync_requested_at`, geradas do catálogo do banco descartável (o `supabase gen types` exige Docker, ausente aqui). Removidos os 4 contornos `as any` que esta rodada havia introduzido (`dispatch.ts`, `sync.ts`). Restam `any` antigos (verba/performance `Db`, `lead-sessions.ts`) que dependem de regenerar o arquivo inteiro contra o banco real — registrado como pendência de manutenção, não de funcionamento.
- **Meta Marketing:** a solicitação manual só é baixada **quando a execução termina** e só se foi feita antes do início dela; se o processo morrer no meio, o marcador permanece e o job refaz (antes era baixada logo após iniciar).
- **CAPI:** teto de 5 tentativas também no envio direto (`max-attempts`), não só no job de retry; falha/exceção do CAPI nunca derruba a resposta do formulário (try/catch na rota).
- **Verba/Performance:** código e schema validados contra Postgres+PostgREST reais (ver §3); sem defeito de código localmente — a falha original só se explica por estado de produção (cache do PostgREST, grants ou migration), que o SQL 15 agora separa.
- **SQL 15** reescrito: veredito por migration + categoria + ação mínima (§5).

## 2. Testes executados na versão final
| Verificação | Resultado |
|---|---|
| `npm run typecheck` | 0 erros |
| `npm run lint` | limpo |
| `npm run test` (Vitest) | 1.032 passaram, 23 pulados (integração sem ambiente), 115 arquivos |
| Banco (pgTAP em Postgres 17, todas as migrations) | 635 checks, 0 falhas |
| `bash supabase/tests/e2e/run.sh` | integração (3 arquivos, 22 testes) + navegador (16 checks) + 47 telas em celular: tudo verde |
| `npm run build` | compila |
| `npm audit` | 0 vulnerabilidades |

**Novos testes desta rodada:** `meta-capi.test.ts` (+6), `route.capi.test.ts` (4), `booking-service.test.ts` (+1), `dispatch.test.ts` (+2); integração com banco real: `sync-flow.integration.test.ts` (9), `budget-performance.integration.test.ts` (6), `business-scenario.integration.test.ts` (7).

### Pixel/CAPI — comprovado
Lead vai ao Pixel do formulário · QualifiedLead só com sessão qualificada (rota) · Schedule só após reserva confirmada, **também com Google FAILED, e a resposta continua dizendo FAILED** (Schedule = reunião confirmada no OS, nunca prova de convite/Google; `custom_data` vazio) · Purchase vai ao Pixel de origem do lead e, se a integração Meta mudou depois, fica FAILED sem enviar · Pixel trocado nunca redireciona evento · deduplicação por `event_id` · retry só de FAILED < 5 tentativas · limite de tentativas · fbc/fbp preservados · falha de CAPI não impede resposta/lead.
### Sync Meta — comprovado em banco real (só a API da Meta é simulada)
Solicitação gravada → "processo morre" → job (rota real) a recupera mesmo com tentativa recente → indicadores/agregados atualizados → baixa do marcador · concorrência (3 simultâneas = 1 inicia, resto `SYNC_ALREADY_RUNNING`) · morte após iniciar: marcador permanece, lock velho (>30 min) liberado, execução interrompida fica FAILED auditável · pedido durante a execução não se perde · falha parcial preserva dados e `last_synced_at` · falha total preserva dados · recuperação histórica (200 dias) em lotes ≤ 90 dias, datas contíguas, sem duplicidade · idempotência.
### Verba/Performance — comprovado em banco real
Posição de verba sob RLS (ADMIN), job grava eventos/alertas via RPC, lançamento manual (constraint+RLS), carregamento + avaliação (custo/lead 20 vs meta 30 → ABOVE), job de performance + relatório diário, conta sem campanhas não recebe recomendação.

## 3. Matriz definitiva de cobertura
Legenda: **PROD** validado em produção (só você) · **ISOL** validado em ambiente isolado (Postgres/PostgREST/navegador reais; Google, Meta, e-mail e GoTrue simulados/ausentes) · **PARC** parcialmente testado · **EXT** configuração externa · **DIAG** diagnóstico de produção · nenhum item está *bloqueado* ou *incompleto* no código.

| Requisito | Estado |
|---|---|
| Slug, URL `/f/{slug}`, editor logado, publicar | ISOL (login real = EXT/PROD) |
| Persistência, UTMs/fbclid, retry sem duplicar | ISOL; sessão `ef92f44f…` = DIAG (SQL 13 + commit implantado) |
| Lead: captação ≠ qualificação, dedupe, CRM on/off | ISOL |
| Respostas / Analytics / funil | ISOL (pgTAP + SQL revisado); números reais = PROD |
| Agendamento nativo: confirmar, reagendar, cancelar, dupla reserva | ISOL |
| Convite Google / Calendar | PARC (mock) — EXT (reconexão, escopos) |
| Pixel/CAPI (Lead, QualifiedLead, Schedule, Purchase, dedup, retry) | ISOL (unit) — EXT/PROD (Test Events) |
| Sync Meta manual durável, recuperação, lotes, parcial | ISOL (banco real) — DIAG (causa raiz do timeout: doc 16) |
| Verba e Inteligência de performance | ISOL (banco real) — DIAG (SQL 15 §5: cache/grants/migration) |
| Financeiro (caixa×competência, parcial, estorno, inadimplência, saldo inicial, fluxo), MRR, LTV, Dashboard gerencial, Cockpit | ISOL (cenário representativo + pgTAP existentes) |
| Clientes ativos/encerrados, serviços recorrente/pontual, contratos | ISOL (cenário) + pgTAP `client_lifecycle`, `ltv_and_recurrence` |
| Aditivos (vigência, MRR) | ISOL (pgTAP `contract_amendments`) |
| Pipeline comercial, Calculadora, Produção, Agenda | ISOL (pgTAP `pipeline_*`, `growth_*`, `native_booking` + unit `lib/production`) + fumaça mobile das 47 telas |
| Limpeza de QA (06/07) | ISOL (`qa_cleanup_compat`); execução = só com IDs aprovados |
| Santtorini (receptor) | UNIT; EXT (endpoint/token do ERP — não alterado) |
| Jobs | ISOL (rota `meta-marketing-sync` real); crons = EXT |

## 4. Migrations necessárias e compatibilidade com o código **atualmente publicado** (origin/main)
Você já aplicou até `20270109`. Pendentes: `20270110`, `20270111`, `20270112`, `20270113100000`, `20270113110000`. O SQL 15 diz quais faltam.
| Migration | Antes do deploy? | Compatível com o código antigo? |
|---|---|---|
| 20270110 agendamento nativo | sim | sim (só objetos novos + gatilho que toca só tabelas novas) |
| 20270112 aditivos no valor mensal | sim | sim (colunas/funções novas) |
| 20270113100000 captação de leads | sim | sim (mesma assinatura das funções; passa a criar lead também para desqualificado com contato e e-mail/observação) |
| 20270113110000 `sync_requested_at` | **obrigatório antes** | sim (coluna nula); **o código novo exige** a coluna — sem ela o job de sync falha na listagem |
| 20270111 proteção do histórico | **depois** do deploy | **não**: revoga DELETE direto usado pelo código antigo ("Excluir lead") |

## 5. Ordem definitiva de implantação
1. Rodar `supabase/maintenance/15_validacao_pendentes_20270110_a_20270113.sql` (somente leitura). Cada falha vem com **categoria** e **ação mínima**: `MIGRATION_AUSENTE` (veredito AUSENTE = aplicar a migration; PARCIAL = extrair só o objeto citado), `INCOMPATIVEL` (corrigir só aquele objeto), `PERMISSAO` (só o grant/revoke indicado), cache (não detectável por SQL: se tudo ok e a tela erra com PGRST202/205 → `notify pgrst, 'reload schema';`). **Nunca reaplicar migration inteira por uma verificação.**
2. Aplicar, na ordem e só as ausentes: `20270110` → `20270112` → `20270113100000` → `20270113110000`.
3. SQL 15 de novo: esperado 0 falhas, exceto o grupo `20270111` (AUSENTE — esperado).
4. **Você autoriza** commit/push → deploy no EasyPanel.
5. Aplicar `20270111100000`. 6. SQL 15: `falhas: 0`. 7. `notify pgrst, 'reload schema';`.
8. Crons (§6) e reconexão do Google. 9. Homologação (§8, §9).

## 6. Configurações externas
Forms/CAPI: `FORMS_META_EVENTS_ENABLED=true` (só após o teste), `META_TOKEN_ENCRYPTION_KEY`, `PUBLIC_FORMS_HOST`, `PUBLIC_BOOKING_BASE_URL`; Pixel do formulário **igual** ao da integração Meta (a publicação bloqueia se diferir). Google: `GOOGLE_OAUTH_CLIENT_ID/SECRET/REDIRECT_URI`, `GOOGLE_TOKEN_ENCRYPTION_KEY`, API Calendar ativa, escopos `calendar.events`, `calendar.freebusy`, `userinfo.email`, reconectar a conta do responsável. Crons (`Authorization: Bearer`): `meta-marketing-sync` 15–60 min (`META_MARKETING_SYNC_SECRET`; atende também a atualização manual e roda verba/performance/notificações), `form-capi-retry` */15 (`FINANCIAL_JOBS_SECRET`), `financial-generation`, `contract-amendments`, `production-recurrence` (diários), `santtorini-kpis` (1x/h, `SANTTORINI_JOBS_SECRET`).

## 7. Diagnósticos de produção (uma rodada)
SQL 15 (+13 para a sessão `ef92f44f…`); `select job_name,status,started_at,error_code from public.job_runs order by started_at desc limit 20`; EasyPanel: commit/imagem em execução, logs `persistência de formulário falhou`, `[meta-marketing] timeout|network`, comandos de rede do doc 16. **Verba/Performance:** abrir a tela, copiar a mensagem exata/código (PGRST202/205 = cache; 42501 = permissão; 42P01 = migration) — o SQL 15 §70–80 classifica.

## 8. Homologação do Forms
1. SQL 15 sem falhas. 2. Formulário existente: abrir no editor, conferir slug, publicar, copiar `https://form.qarvon.com/f/<slug>`. 3. Celular, anônimo: responder qualificado → Respostas/CRM (lead, origem, e-mail, observação). 4. Repetir não qualificado com contato → vira lead com "NÃO qualificado". 5. Agendar → Agenda e Google, convite no e-mail; reagendar; cancelar. 6. Sem Google conectado: a tela deve dizer "convite ainda não enviado". 7. Analytics: contagens batem com Respostas.

## 9. Homologação da Meta
1. Marketing: "Atualizar" → resposta imediata; `job_runs`/`sync_log` SUCCESS; indicadores mudam. 2. Derrubar a conexão durante a atualização (ou esperar o cron): o job conclui. 3. Verba: abrir a tela da conta, lançar saldo, ver autonomia; Inteligência: modelo com meta, ver classificação e relatório. 4. CAPI (Pixel de **teste**, nunca o de produção): Events Manager → Test Events: PageView, Lead, QualifiedLead, Schedule com `event_id` iguais aos do navegador (dedup). 5. Purchase só no primeiro pagamento e no Pixel de origem.

## 10. Pendências exclusivamente externas
Reconexão/escopos do Google · Test Events da Meta · causa raiz do timeout da Meta (comandos do doc 16 na VPS) · estado do PostgREST/grants em produção (SQL 15) · sessão `ef92f44f…` · crons no EasyPanel · endpoint/token do ERP Santtorini · aprovação de IDs para limpeza de QA · regenerar `types/database.ts` inteiro contra o banco real (precisa Docker/CLI ligado ao Supabase).
