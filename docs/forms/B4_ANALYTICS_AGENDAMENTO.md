# B4 — Analytics de aquisição, agendamento nativo, preferências, Meta (preparação)

Status: **implementado e validado localmente** (Postgres descartável, typecheck, lint, testes unitários, build). **Não validado na aplicação hospedada.** Nada commitado/enviado.

## 1. Banco — `20261224100000_forms_analytics.sql` (rollback: `supabase/maintenance/rollback_20261224100000.sql`, testado)
- `public_forms`: `macro_niche`, `sub_niche`, `specialty_question_id` (nicho **anunciado**; o formulário usado é a própria linha; a **especialidade informada** vem da resposta à pergunta indicada).
- `leads`: `contact_blocked_at/_reason/_by` (bloqueio de contatos futuros).
- `appointments`: `attendance` PENDING/ATTENDED/NO_SHOW (+quem/quando). Só reunião CONFIRMADA e já iniciada pode ser marcada.
- `form_consents` (RLS ADMIN/SALES): por sessão e finalidade (`REQUEST_FOLLOWUP` = contato ligado ao pedido; `PROMOTIONAL` = adicional), versão do aviso, origem e data.
- RPCs: `forms_acquisition`, `forms_question_funnel` (ADMIN), `set_form_dimensions` (ADMIN), `set_lead_contact_block`, `set_appointment_attendance` (ADMIN/SALES), `record_form_consent` e `get_session_booking_target` (service_role).
- Rollback apaga consentimentos registrados (exporte antes).

## 2. Definições (única fonte: `lib/public-forms/analytics.ts` + RPCs; Cockpit reutiliza)
- Coorte: sessões por `started_at`. Abandono = sessão pendente inativa há mais de 24 h (janela fixa `INACTIVITY_HOURS`); sessão ativa é "em andamento". Desqualificação é decisão do critério, nunca "desistência". Retentativas/recargas: sessão única (`session_key`) e eventos deduplicados — não contam duas vezes.
- Leads, agendamentos, comparecimentos, propostas e contratos são contados **distintos por lead**; só agendamento CONFIRMADO conta (clique não conta). Reagendamento/cancelamento ficam em colunas próprias.
- Investimento: `ad_metrics_daily` casado com utm_campaign/utm_term/utm_content por nome (case-insensitive) ou ID Meta; só nos recortes campanha/conjunto/anúncio/total. Sem vínculo, moeda mista → **indisponível (null)**, nunca zero. Sessões com campanha sem vínculo geram aviso de gasto parcial.
- CPL = gasto ÷ contatos identificados; custo por qualificado/agendada/realizada; **CAC de mídia** = gasto ÷ contratos conquistados. **CAC completo = indisponível** (custos comerciais/equipe não são atribuídos por lead — METRICS §35). Ticket médio = TCV ÷ negócios com TCV. MRR adquirido = soma dos deals. Receita recebida e LTV realizado: `getClientFinance` (regras do financeiro) dos clientes conquistados, limitado a 25 clientes por consulta.
- Visitas: **indisponível** (só há registro a partir da 1ª interação).
- Limitação: ads sem utm_content/utm_term preenchidos não são comparáveis por anúncio/conjunto; gasto por nicho é indisponível (uma campanha pode atender vários nichos).

## 3. Telas
- `/forms/analytics` (ADMIN): filtros (período, formulário, versão, macro/sub, origem, campanha, conjunto, anúncio), comparação por dimensão, análise por pergunta (versão selecionada).
- Cockpit: seção "Aquisição" (investimento, qualificados, agendadas, realizadas, contratos, MRR adquirido, CAC mídia, resumo por macronicho).
- CRM (painel do lead): bloqueio de contatos futuros, consentimento promocional da sessão, reuniões com "Compareceu / Não compareceu".
- Editor: macro/sub, pergunta da especialidade, pergunta opcional, aviso de privacidade (versão, texto, opção promocional desmarcada), agendamento `native`.

## 4. Agendamento nativo
`scheduling.mode`: `native` (agenda do OS), `external` (redirecionamento autorizado), `none`. Em `native`, `POST /api/forms/schedule {slug, session_id}` (rate-limited, schema estrito) pede ao banco o alvo **da própria sessão**; só emite se publicada, qualificada, com lead e modo native; usa `issuePublicBookingLinkSystem` (token com hash, 14 dias, uso único de finalidade). A resposta contém apenas a URL. O link aponta para `APP_BASE_URL` (host administrativo; o host público nunca serve `/agendar`). Formulários existentes (modo external/sem modo) mantêm o comportamento. Cancelamento/reagendamento seguem o módulo de agenda.

## 5. Preferências e avisos
Aviso opcional na capa com versão; checkbox promocional desmarcado por padrão. O servidor só grava o consentimento se a versão enviada for a da configuração publicada. Não há WhatsApp automático nem repasse a automações. O bloqueio de contato no CRM fica registrado no lead (**os fluxos que disparam mensagens devem consultar `contact_blocked_at`** — hoje nenhum envio automático existe). O texto do aviso é do responsável (revisão jurídica pendente).

## 6. Meta (preparação, desligada)
`lib/public-forms/meta-events.ts`: marcos Lead (identificado), QualifiedLead, Schedule (agendamento confirmado), Purchase (já enviado pelo fluxo existente de `conversion_events` — **não duplicar**). `event_id` determinístico `forms:<marco>:<sessão>` (mesmo no Pixel e na CAPI = deduplicação); sem respostas, faturamento, qualificação detalhada ou PII; `FORMS_META_EVENTS_ENABLED=false`. **Nenhum envio implementado** — falta ligar à CAPI existente após validar nomes dos eventos no Gerenciador de Eventos.

## 7. Variáveis
`APP_BASE_URL` (nova, obrigatória para native), `FORMS_META_EVENTS_ENABLED` (reservada, false), `PUBLIC_FORMS_HOST`, `PUBLIC_FORMS_REDIRECT_HOSTS` (B1–B3).

## 8. Apontar `form.qarvon.com` para o OS (EasyPanel) — **não executar sem autorização**
1. Pré-requisitos: migrations 20261222, 20261223 e 20261224 aplicadas (nessa ordem) com backup; deploy do OS com `PUBLIC_FORMS_HOST=form.qarvon.com` e `APP_BASE_URL=https://<host do OS>`; formulários importados/publicados pelo editor (sofa, porcelanato, geral; slugs antigos preservados).
2. Teste prévio sem DNS: `curl -H "Host: form.qarvon.com" https://<host do OS>/f/<slug>` → 200; `/clientes`, `/login`, `/api/jobs/x` → 404; `/f/<slug-inexistente>` → 404.
3. EasyPanel: no serviço do OS, adicionar domínio `form.qarvon.com` (HTTPS/Let's Encrypt, porta do app). No provedor DNS, reduzir o TTL do registro de `form` com antecedência (≤300 s), depois trocar o destino (A/CNAME) do serviço independente para o do OS.
4. Smoke: abrir cada slug; concluir um fluxo fictício; ver sessão em `/forms/respostas`; conferir evento Pixel/destinos reais só com dados de teste combinados; agendamento nativo/externo conforme configuração.
5. **Rollback**: devolver o DNS ao destino do serviço independente (TTL baixo = minutos); o serviço antigo permanece ativo e intocado até a aprovação final; o OS não precisa ser alterado. Sessões gravadas no OS permanecem no banco.
6. Só desativar o Forms independente após o proprietário validar tudo na produção.

## 9. Checklist de produção
Backup do banco → migrations 22/23/24 → variáveis → deploy → publicar versões → smoke por Host → validar `/forms/analytics` com dados reais (CPL/gasto batendo com Tráfego Pago) → validar agendamento nativo com um lead de teste → conferir RLS (SALES não vê analytics) → só então DNS.

## 10. Validado × não validado
Validado (local): 26 asserções SQL de analytics com resultados pré-calculados (sessões, abandono vs andamento, gasto, MRR, CAC, consentimento, bloqueio, comparecimento, isolamento de organização, permissão); rollback; suíte SQL completa (falhas só as 2 pré-existentes de `lead_stage_history`); testes unitários (derivações, perguntas opcionais, Meta, rota de agendamento com integrações simuladas); typecheck, lint, build.
**Não validado:** telas na aplicação hospedada; matriz visual mobile/desktop dos 3 formulários (o driver automatizado foi negado pelo ambiente e não foi contornado); agendamento nativo ponta a ponta; envio Meta (não implementado); efeito do bloqueio de contato em integrações (não há envio automático).
