# Release B1–B4 — Forms integrado ao Qarvon OS (analytics, agendamento nativo, preferências)

Commits: `26d7ae8` (B1–B3) + `feat(forms): complete acquisition analytics, native scheduling and contact preferences` (B4). Publicação **somente no OS**: sem DNS, sem desativar o Forms independente, sem eventos reais Meta/Cal.com.

## Pré-requisitos (nesta ordem)
1. **Backup** completo do Supabase (ver "Preservação antes de rollback").
2. Migrations, em ordem: `20261222100000_public_forms`, `20261223100000_form_manager`, `20261224100000_forms_analytics`. Todas aditivas (tabelas, colunas com default/nulas, funções, policies). Nenhuma remove ou reescreve dado existente.
3. Variáveis no EasyPanel (valores reais só lá; nunca no repositório):
   - `SUPABASE_SERVICE_ROLE_KEY` — **obrigatória e real**. Usada por `createAdminClient` na rota pública de progresso, na rota de agendamento e na resolução de slug. Chave de demonstração/inválida → 401 nesses fluxos.
   - `APP_BASE_URL` — **obrigatória para agendamento `native`** (ex.: `https://<host do OS>`, sem barra final). Ausente → `/api/forms/schedule` responde 503 e o botão mostra erro; demais fluxos seguem.
   - `PUBLIC_FORMS_HOST` — host público (padrão `form.qarvon.com`). Só ativa o isolamento quando o DNS apontar; antes disso nada muda.
   - `PUBLIC_FORMS_REDIRECT_HOSTS` — opcional; hosts extras autorizados no redirecionamento externo (além de cal.com / app.cal.com).
   - `FORMS_META_EVENTS_ENABLED` — **manter `false`** (nenhum código envia eventos de formulário à Meta nesta release).
4. Deploy do OS **depois** das migrations.

## Compatibilidade
- Código anterior (release A1–A3) + banco com as 3 migrations: seguro (apenas objetos novos/aditivos).
- Código novo sem a migration 24: `/forms/analytics`, consentimento, bloqueio de contato e presença falham; o resto do OS não depende. Sem as migrations 22–23: `/forms` e `/f/*` falham.
- Formulários existentes (sem `privacy`, `optional`, `scheduling.mode`) comportam-se como antes.

## Segurança da rota `POST /api/forms/schedule`
- Público (permitido no host de formulários), sem sessão de usuário. Corpo estrito (`slug` e `session_id`; campos extras → 400).
- **Titularidade da sessão**: o `session_id` é um UUID v4 (122 bits) gerado no navegador do visitante e nunca listado/exposto a terceiros; a rota exige formato UUID e só serve a combinação slug + session_id exata. Quem não possui o UUID não obtém link. É prova por posse de segredo (bearer), sem login — limite assumido: quem vazar o UUID da própria sessão pode emitir link do próprio lead.
- O lead vem do **banco**, nunca do corpo. Condições: formulário PUBLISHED, versão fixada na sessão com `scheduling.mode = native`, sessão `qualified` e com `lead_id`. Caso contrário 404 genérico (sem diferenciar motivo).
- A função `get_session_booking_target` é `service_role` apenas, `search_path` vazio, devolve só `lead_id/qualified/mode`.
- Token de agendamento: hash no banco, expira em 14 dias, finalidade única (agendar). Resposta = só a URL.
- Rate limit em memória por IP (compartilhado com o endpoint de progresso); em múltiplas réplicas o limite é por instância. Falhas → 503 com `Retry-After`.

## Falhas antigas de banco (não relacionadas, não alteradas)
`pipeline_isolation.sql` e `pipeline_rpc.sql` (1 asserção cada) esperam DELETE em `lead_stage_history` bloqueado para `authenticated`; a migration `20261209140000` criou deliberadamente a policy que o permite. Policies e testes **não foram modificados**; decisão do proprietário pendente (restringir a policy ou atualizar os testes). Resto da suíte SQL passa.

## Preservação antes de qualquer rollback destrutivo (produção)
Rollbacks em `supabase/maintenance/` apagam dados criados pelas migrations. Antes de executar:
1. Backup completo (`pg_dump -Fc`) e confirmação de restauração em ambiente descartável.
2. Export das tabelas, p. ex.: `\copy (select * from public.form_consents) to 'form_consents.csv' csv header` e idem para `form_sessions`, `form_events`, `form_ingest_failures`, `public_forms`, `public_form_versions` (e colunas `leads.contact_block*`, `appointments.attendance*`).
3. Guardar os CSV/dump fora do servidor, com acesso restrito (contêm dados pessoais).
4. Rollback B4 apaga `form_consents` e as colunas de bloqueio/presença/nicho — **perde consentimentos e bloqueios**; reverter para o Forms independente pelo DNS **não exige** rollback de banco. Prefira manter as tabelas e apenas reverter DNS/deploy.
5. Rollbacks B2/B3 apagam sessões e respostas: só executar com o export do item 2 validado.

## Smoke tests finais (após migrations + deploy, sem DNS)
1. `/forms` (ADMIN) lista os formulários; importar sofa/porcelanato/geral pelo botão e publicar.
2. `curl -H "Host: form.qarvon.com" https://<OS>/f/<slug>` → 200; mesmo Host em `/clientes`, `/login`, `/api/jobs/x`, `/forms` → 404; `/f/inexistente` → 404.
3. Fluxo de teste (nome/WhatsApp fictícios) até qualificado: sessão em `/forms/respostas`; lead criado no CRM; painel do lead mostra o formulário.
4. Desqualificado: sessão sem lead; motivo registrado; **não** conta como abandono.
5. Aviso de privacidade (se configurado): consentimento aparece no painel do lead (promocional "não aceitas" por padrão).
6. Agendamento: modo `external` redireciona ao destino autorizado; modo `native` (com `APP_BASE_URL`) abre `/agendar/<token>`; sessão desqualificada ou slug trocado → erro; agendar de verdade só com lead de teste.
7. `/forms/analytics`: sessões/qualificados batem com `/forms/respostas`; gasto bate com Tráfego Pago; sem campanha vinculada → "indisponível".
8. Cockpit: seção Aquisição coerente com a página de analytics; SALES não vê analytics (403/redirect).
9. CRM: bloquear/desbloquear contatos futuros; marcar Compareceu só em reunião passada.
10. Confirmar no Gerenciador de Eventos/Cal.com que **nenhum** evento real chegou durante os testes.

## Não validado (declaração)
Nada foi validado na aplicação hospedada. Matriz visual mobile/desktop dos 3 formulários pendente (driver automatizado negado; não contornado). Eventos Meta: apenas preparação. Texto do aviso de privacidade: revisão jurídica do responsável.
