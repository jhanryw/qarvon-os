# Qarvon OS — Proposta de Release v1.0.0 (Encerramento da V1)

**Data:** 2026-12-05  
**Versão proposta:** `v1.0.0` (sem tag criada e sem push automático ao remoto)  
**Status formal:** **Pronta para preparação de implantação e aprovação do proprietário** — a V1 **somente deve ser considerada concluída após aprovação do proprietário e validação dos requisitos essenciais de produção**.

---

## 1. Verificação final dos módulos (estado atual)

| Módulo | Classificação | Evidência e observações |
|---|---|---|
| **Autenticação** | **Validado ao vivo** | Login, sessão, redirecionamento `/login` → `/dashboard` ou `/sem-acesso`, `profiles` e RLS validados no Supabase self-hosted. Ressalva externa: `SUPABASE_SERVICE_ROLE_KEY` em `.env.local` está com chave demo (`iss: "supabase-demo"`), bloqueando apenas rotinas sem sessão (`createAdminClient()`). |
| **Clientes** | **Validado ao vivo** | Listagem, busca, filtros, cadastro, edição, detalhe e serviços contratados validados ao vivo. Na Fase 8, `/clientes/[id]` foi reorganizado em Central do cliente com abas condicionais (reorganização em abas + aba Relacionamento aguardando validação pós-migration `20261207130000`). "Acessos/credenciais de terceiros" fora do escopo inicial (`docs/SECURITY.md` §4). |
| **Serviços** | **Implementado, aguardando validação** | Cadastro de `client_services` no cliente e seleção no fechamento `WON` validados ao vivo; porém `/configuracoes/servicos` (`default_financial_category_id`) e o rateio por serviço no contrato aguardam aplicação da migration `20261207120000` e validação ao vivo. |
| **Tráfego pago** | **Bloqueado por configuração externa** | Cliente HTTP da Marketing API, normalização, sync incremental/histórico, verbas, métricas derivadas, alertas persistidos, histórico de otimizações, relatórios semanais e `/api/jobs/meta-marketing-sync` implementados e testados com fixtures/mocks; estados vazios validados contra o banco real. Bloqueado pela ausência de App Meta for Developers / token `ads_read`, conferência manual de `action_types` no Ads Manager e Cron Job no EasyPanel. |
| **Produção** | **Validado ao vivo** | Kanban por cliente, criação/edição de tarefas, arquivamento/restauração (com filtro "Mostrar arquivadas"), CRUD e reordenação de etapas (`/configuracoes/producao`), `/producao/todas`, `/producao/minhas-tarefas`, filtros, calendário editorial com drag-and-drop de datas, agenda de gravações e recorrência automática sem duplicação validados ao vivo. Exceção pontual: exclusão de etapa com reatribuição de tarefas reais revisada por código (testada ao vivo com etapas vazias). |
| **CRM comercial** | **Validado ao vivo** | Pipeline Kanban, lista de leads, atividades (`lead_activities`), dashboard comercial (`/crm/dashboard`), propostas e conversão `WON` → cliente com serviços validados ao vivo. Pendências pontuais: revalidação ao vivo da edição de proposta `DRAFT` após migration `20261206130100`, teste ao vivo de re-fechamento/vinculação manual no modal `WON`, warning de hidratação não-bloqueante em `/crm/pipeline`, e Meta Conversions API bloqueada sem credenciais Meta. |
| **Formulário** | **Bloqueado por configuração externa** | Endpoint `POST /api/integrations/leads` implementado e testado (eventos `progress`/`disqualified`/`calendar_redirect`, criação idempotente de lead e emissão automática de link de agendamento); `form.qarvon.com` dispara eventos de progresso com 200 OK. Bloqueado pela `SUPABASE_SERVICE_ROLE_KEY` demo (401 no `createAdminClient()`) e alinhamento de env/credencial do `form.qarvon.com` para produção. |
| **Agenda** | **Bloqueado por configuração externa** | Agenda interna (`/agenda` — criação, edição no drawer, cancelamento com motivo, overlay de captações e prazos da produção) validada ao vivo. Agenda pública (`/agendar/[token]`, cancelar/reagendar) bloqueada pela `SUPABASE_SERVICE_ROLE_KEY` demo; Google Calendar/Meet bloqueado pela falta de credenciais Google Cloud OAuth; e-mail transacional depende de Resend (hoje só loga no servidor). Gap menor de UX: `/configuracoes/agenda` sem aba no `SettingsSubnav`. |
| **Contratos** | **Validado ao vivo** | Modelos (`/contratos/modelos`), preview, criação em `DRAFT`, geração de minuta imutável, PDF (`/api/contratos/[id]/pdf`), ativação, registro de assinatura externa (Drive + data), renovação vinculada e rescisão com motivo validados ao vivo. Aguardam aplicação e revalidação as migrations `20261207110000` (correção de tipo `date` em `signed_at`) e `20261207120000` (rateio por serviço). Assinatura eletrônica (Autentique) permanece externa/manual na V1. |
| **Financeiro** | **Implementado, aguardando validação** | Contas, categorias, centros de custo, contas a receber/pagar, pagamentos parciais, fluxo de caixa, DRE gerencial, MRR/ARR simplificados e margem de contribuição por cliente validados ao vivo com conferência numérica manual. Entretanto, a geração automática de contas do mês (`42P10` nos índices parciais) e a classificação da receita contratual na DRE dependem das migrations `20261207110100` e `20261207120000` (ainda não aplicadas/revalidadas ao vivo). Integração bancária, emissão fiscal e Churn MRR/CAC/LTV fora do escopo da V1. |
| **Dashboard gerencial** | **Implementado, aguardando validação** | `/dashboard` agrega Financeiro, Comercial, Clientes, Produção, Agenda, Contratos e "Clientes sem alinhamento recente" por período. Aguarda aplicação das migrations pendentes (`20261207110100`, `20261207120000`, `20261207130000`) e validação ao vivo. "Receita contratada futura" explicitamente não implementada por falta de metodologia aprovada. |
| **Relacionamento** | **Implementado, aguardando validação** | Aba Relacionamento em `/clientes/[id]` (registro de reuniões de alinhamento, frequência configurável, cálculo determinístico de atraso sem health score/IA) e alerta em `/dashboard` implementados, aguardando aplicação da migration `20261207130000` e validação ao vivo. |
| **Configurações** | **Validado ao vivo** | `/configuracoes/pipeline` e `/configuracoes/producao` validados ao vivo; `/configuracoes/servicos` aguardando validação (`20261207120000`); `/configuracoes/integracoes/meta`, `/configuracoes/integracoes/meta-marketing` e `/configuracoes/agenda` bloqueados por credenciais externas. |

---

## 2. Validação dos 5 fluxos completos de negócio

1. **Fluxo comercial** (`Formulário → lead → agendamento → reunião → proposta → fechamento → cliente → contrato → financeiro`):
   - **Quebras/bloqueios externos:** `Formulário → lead` e `→ agendamento público / Google Meet / e-mail` estão bloqueados até substituir `SUPABASE_SERVICE_ROLE_KEY`, confirmar a credencial de `form.qarvon.com` e configurar Google OAuth + Resend.
   - **Trecho operacional ao vivo:** `reunião (agenda interna) → proposta → fechamento → cliente → contrato`.
   - **Trecho aguardando migration:** `contrato → financeiro` (geração automática da mensalidade sem erro `42P10` e classificação na DRE aguardam `20261207110100` + `20261207120000`).
2. **Fluxo de produção** (`Cliente → serviço contratado → tarefa → responsável → produção → aprovação → publicação`):
   - **Operacional ao vivo:** cadastro de cliente + serviço, criação de tarefas no Kanban (`/producao/[clientId]`), atribuição de responsável, execução/roteiro/links do Drive, aprovação manual via WhatsApp + movimentação no Kanban, calendário editorial (`publish_date`), agenda de gravações (`capture_date`) e geração automática da próxima ocorrência ao concluir tarefa recorrente. (Criação de tarefas a partir do serviço contratado é manual, sem automação implícita.)
3. **Fluxo de tráfego** (`Conta de anúncios → sincronização → orçamento → indicadores → alertas → relatório semanal`):
   - **Bloqueado externamente na ponta de entrada:** sem App Meta for Developers / token `ads_read` e Cron Job no EasyPanel, nenhuma conta real sincroniza ainda.
   - **Lógica interna pronta e testada:** cálculo de verba, indicadores com `null` explícito, alertas persistidos e gerador determinístico de relatório semanal validados por testes unitários com fixtures — nunca validados com dados reais da Meta API.
4. **Fluxo financeiro** (`Contrato → mensalidade → classificação → recebimento → DRE → fluxo de caixa → dashboard`):
   - **Trecho validado ao vivo:** `recebimento → DRE → fluxo de caixa` (conferido manualmente com valores reais de teste).
   - **Trecho aguardando migration e revalidação:** `Contrato → mensalidade → classificação` (`20261207110100` e `20261207120000`) e consolidação final no `/dashboard` gerencial.
5. **Fluxo de relacionamento** (`Cliente → alinhamento → decisões → responsáveis → acompanhamento → renovação`):
   - **Aguardando validação ao vivo:** registro de reuniões, decisões, responsáveis e frequência de acompanhamento dependem da migration `20261207130000`; renovação de contrato (`renewContract`) já validada ao vivo.

---

## 3. Funcionalidades concluídas vs. validadas ao vivo

- **Concluídas em código e migrations (100 migrations, Fases 0–8 completas no escopo V1):** Auth/multi-tenant RLS, Clientes + Central do cliente, Serviços + classificação DRE, Tráfego pago (Meta Marketing API + job), Produção completa, CRM + Propostas + Dashboard comercial + Intake de formulário, Agenda interna + pública + Google Calendar/Meet + e-mail (fallback log), Contratos (modelos, minutas, PDF, assinatura externa, renovação, rescisão), Financeiro (contas, receber/pagar, parciais, recorrências, fluxo de caixa, DRE, MRR/ARR, margem de contribuição, rateio por serviço), Relacionamento/Alinhamentos e Dashboard gerencial.
- **Validadas ao vivo contra o Supabase self-hosted:** Auth, Clientes (núcleo), Produção (quase total), CRM/Pipeline/Dashboard comercial/Propostas (criação)/Fechamento `WON`, Agenda interna, Contratos (núcleo e PDF), Financeiro (fluxo de caixa, DRE manual, recebimentos/pagamentos parciais, margem de contribuição) e Configurações de Pipeline/Produção.

---

## 4. Bloqueios de produção e configurações externas pendentes

### Bloqueios críticos de produção
1. **`SUPABASE_SERVICE_ROLE_KEY` de demonstração (`iss: "supabase-demo"`):** bloqueia `createAdminClient()`, impedindo agendamento público (`/agendar/[token]`), intake de leads (`POST /api/integrations/leads`) e disparo automático de link de agendamento.
2. **Migrations pendentes no Supabase self-hosted:** confirmar e aplicar as migrations ainda não executadas (em especial `20261206130000`, `20261206130100`, `20261207110000`, `20261207110100`, `20261207120000` e `20261207130000`) antes de qualquer operação real.

### Configurações externas pendentes
1. **Google Cloud Console (Agenda):** criar OAuth Client (`GOOGLE_OAUTH_CLIENT_ID/SECRET/REDIRECT_URI`) e gerar `GOOGLE_TOKEN_ENCRYPTION_KEY`.
2. **Meta for Developers (Tráfego pago e CAPI):** criar App Business, System User (`ads_read` apenas), configurar token na UI (`/configuracoes/integracoes/meta-marketing`), validar `action_types` contra o Meta Ads Manager e configurar o Cron Job no EasyPanel para `POST /api/jobs/meta-marketing-sync`.
3. **Formulário externo (`form.qarvon.com`):** confirmar token Bearer em `integration_credentials` + `INTEGRATION_TOKEN_PEPPER` e validar submissão real ponta a ponta após corrigir `SUPABASE_SERVICE_ROLE_KEY`.
4. **Provedor de e-mail (Resend):** contratar e configurar `RESEND_API_KEY` e `SCHEDULING_EMAIL_FROM` (sem isso, o agendamento funciona normalmente, porém o e-mail só é registrado em log do servidor).

---

## 5. Riscos conhecidos e melhorias opcionais (pós-V1 / manutenção)

### Riscos conhecidos
- **Conferência de `action_types` da Meta Marketing API:** a lista de prioridade em `lib/meta-marketing/action-types.ts` foi escrita sem chamadas reais à Meta; na primeira sincronização real é obrigatório comparar `leads`/`conversations_started`/`purchases` com o Meta Ads Manager.
- **Idempotência de re-fechamento `WON` e edição de proposta `DRAFT`:** precisam de teste ao vivo após as migrations `20261206130100` e demais pendentes.
- **Testes pgTAP (`supabase/tests/database/`):** os 9 arquivos SQL ainda não rodaram via `supabase test db` em ambiente com Postgres+pgTAP local (embora RLS de base tenha sido validada empiricamente na M0).
- **Ausência de cobertura unitária dedicada** nos módulos adicionados ao final da V1 (`receivable_category_splits` e `client_alignment_meetings`) — validados hoje via typecheck/lint/build e revisão de código.
- **Build local Turbopack vs Webpack:** neste ambiente macOS, `npm run build` (Turbopack) apresentou erro interno de spawn/IPC em `app/globals.css`, enquanto `npx next build --webpack` concluiu com sucesso todas as 37 rotas; validar o build no container Linux (`Dockerfile`) durante o deploy no EasyPanel.

### Melhorias opcionais (não bloqueantes, não iniciar na V1)
- Adicionar aba "Agenda" em `SettingsSubnav` (`app/(app)/configuracoes/settings-subnav.tsx`) para acesso direto a `/configuracoes/agenda` sem digitar a URL.
- Expor edição de `client.drive_links` e `client_internal_owners` na UI do cliente.
- Corrigir warning de hidratação não-bloqueante em `/crm/pipeline`.
- Limpar registros de teste (`TESTE QA...`, `QA Teste Empresa...`) antes da entrada de clientes reais.
- Remover interface legada sem uso em `lib/meta-marketing/types.ts` e log diagnóstico temporário de pepper em `app/api/integrations/leads/route.ts` após estabilização.

---

## 6. Procedimento para iniciar a operação real

1. Executar o checklist completo de **`docs/DEPLOY_CHECKLIST.md`** (backup prévio, aplicação das 100 migrations, troca da `SUPABASE_SERVICE_ROLE_KEY`, build/deploy no EasyPanel, health check e smoke tests).
2. Validar ao vivo as 4 áreas que dependiam das migrations/chave pendentes:
   - Edição de proposta `DRAFT` (`/crm`).
   - Agendamento público (`/agendar/[token]`) + intake `POST /api/integrations/leads` (`form.qarvon.com`).
   - Geração mensal de contas + classificação na DRE + `signed_at` em contratos (`/financeiro`, `/contratos`, `/configuracoes/servicos`).
   - Central do cliente + Relacionamento (`/clientes/[id]`) + Dashboard gerencial (`/dashboard`).
3. Arquivar/limpar quaisquer leads, clientes, contratos, tarefas ou lançamentos financeiros de QA (`TESTE QA...`).
4. Seguir **`docs/ONBOARDING_CHECKLIST.md`** para cadastrar os clientes reais da Qarvon.
5. Distribuir **`docs/TEAM_GUIDE.md`** aos 3 usuários para início da rotina diária e semanal.
6. Após aprovação formal do proprietário e confirmação dos itens acima em produção: criar a tag `v1.0.0` e enviar ao repositório remoto manualmente.

---

## 7. Nota de release sugerida (`v1.0.0`)

```text
Qarvon OS v1.0.0

Primeira versão operacional interna da Qarvon Media, cobrindo:
- Autenticação e isolamento multi-tenant por organização (Supabase Auth + RLS)
- Central do cliente, serviços contratados e registro de reuniões de relacionamento
- CRM comercial (pipeline Kanban configurável, histórico imutável, propostas, dashboard e intake de formulário)
- Agenda interna e pública (com suporte opcional a Google Calendar/Meet e e-mail transacional)
- Produção audiovisual e social media (Kanban por cliente, etapas configuráveis, recorrências, calendário editorial e agenda de gravações)
- Contratos (modelos versionados com placeholders, minutas imutáveis, exportação em PDF, vigência, renovação e rescisão)
- Financeiro gerencial (contas a receber/pagar, pagamentos parciais, recorrências, fluxo de caixa, DRE com rateio por serviço, MRR/ARR e margem de contribuição)
- Tráfego pago (Meta Marketing API leitura, verbas, alertas, relatórios semanais e histórico de otimizações — sujeito à configuração de credenciais Meta e Cron Job)
- Dashboard gerencial consolidado
```
