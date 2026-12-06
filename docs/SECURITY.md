# Qarvon OS — Security

Checklist prático. Princípios gerais já estão em `docs/ARCHITECTURE.md`
§5 e `CLAUDE.md` §5 — este documento é a lista de verificação ao
implementar algo novo, não uma repetição dos princípios.

## 1. Já implementado (preservar)

- RLS habilitada em toda tabela de negócio criada até aqui (confirmado
  por varredura de todas as migrations na revisão de segurança da
  Etapa 5 — nenhuma tabela `create table public.*` sem o `enable row
  level security` correspondente), incluindo: `organizations`,
  `profiles`, `leads`, `lead_sources`, `pipelines`, `pipeline_stages`,
  `lead_stage_history`, `deals`, `lost_reasons`, `integration_credentials`,
  `lead_submissions`, `lead_attribution`, `meta_integrations`,
  `meta_integration_secrets`, `conversion_events`, `contracts`,
  `contract_services`, `contract_versions`, `receivables`,
  `receivable_payments`, `payables`, `payable_payments`,
  `recurring_expense_templates`, `financial_accounts`,
  `financial_categories`, `receivable_category_splits`,
  `production_tasks`, `appointments`, `google_calendar_connections`.
- RPCs `SECURITY DEFINER` como único caminho de escrita quando a regra
  de negócio exige atomicidade/lock, sem policy de INSERT/UPDATE
  concorrente na tabela (RPC ignora RLS, então nenhuma policy "solta" é
  necessária nem deve existir): `move_lead_to_stage`,
  `register_receivable_payment`, `register_payable_payment`. **Lição
  da Etapa 5** (`docs/DECISIONS.md` #68): ao migrar uma tabela de
  "escrita direta pelo client" para "escrita só por RPC", a policy de
  INSERT/UPDATE antiga precisa ser removida na mesma migration — do
  contrário ela continua ativa e reabre o bypass que a RPC foi criada
  para fechar.
- FKs compostas `(id, organization_id)` para impedir, no banco, que uma
  linha referencie outra organização — não depende só de RLS.
- `lead_stage_history` sem policy de INSERT/UPDATE/DELETE direta — escrita
  só pela função transacional `move_lead_to_stage`.
- Tokens de integração externa (`integration_credentials.token_hash`):
  HMAC + pepper (`INTEGRATION_TOKEN_PEPPER`), nunca texto puro.
- Access token da Meta CAPI: cifrado com `pgcrypto`
  (`META_TOKEN_ENCRYPTION_KEY`), nunca texto puro; decifrado só por função
  `service_role`-only no momento do disparo.
- Nenhuma variável sensível (`SUPABASE_SERVICE_ROLE_KEY`,
  `INTEGRATION_TOKEN_PEPPER`, `META_TOKEN_ENCRYPTION_KEY`) tem prefixo
  `NEXT_PUBLIC_`.
- `proxy.ts` isola corretamente rotas autenticadas por Bearer
  (`api/integrations/*`) e sem auth (`api/health`) do fluxo de sessão
  Supabase.
- Erros logados de forma estruturada (`logSupabaseError`), nunca o objeto
  completo sem filtrar (evita vazar token/secret que uma versão futura do
  client venha a incluir em outro campo).

## 2. Checklist para funcionalidade nova

Antes de considerar uma feature pronta:

- [ ] Toda tabela nova multi-tenant tem `organization_id` + RLS
      (`SELECT`/`INSERT`/`UPDATE` restritos à própria organização;
      `DELETE` só se houver decisão explícita de permitir exclusão física)
- [ ] FKs compostas quando a tabela referencia outra tabela multi-tenant
- [ ] Nenhum secret/token em texto puro no banco — hash (se só precisa
      comparar) ou cifragem (se precisa recuperar em texto puro para uso
      externo)
- [ ] Nenhuma env var sensível com prefixo `NEXT_PUBLIC_`
- [ ] Rotas de API que não usam sessão Supabase (integrações externas)
      estão excluídas do matcher de `proxy.ts` e autenticam por outro
      mecanismo explícito (Bearer, assinatura de webhook)
- [ ] Logs de erro não incluem token, secret, password ou payload bruto
      não filtrado
- [ ] Mudança de estado relevante (estágio, fechamento, pagamento,
      recebimento, otimização de campanha) gera histórico, não só
      atualiza o estado atual
- [ ] Toda rota pública nova (sem sessão Supabase — link por token,
      endpoint server-to-server, cron) está explicitamente excluída do
      matcher de `proxy.ts` **e** de `lib/supabase/public-paths.ts`
      quando for uma página renderizada (não só uma API route) — lição
      da Etapa 5 (`docs/DECISIONS.md` #67): sem isso, `updateSession`
      redireciona a requisição para `/login` antes de qualquer lógica
      própria rodar, e como o método original é preservado no redirect,
      um `POST` acaba em `405` (login só aceita `GET`)
- [ ] Ao substituir "escrita direta pelo client autenticado" por "RPC
      SECURITY DEFINER com lock", remover a policy de INSERT/UPDATE
      antiga na mesma migration — lição da Etapa 5
      (`docs/DECISIONS.md` #68)

## 3. Pendente — integrações futuras

### Meta Marketing API (Fase 2)

- Requer um novo app Meta for Developers (ainda não criado) com permissão
  de leitura (`ads_read`), **nunca** `ads_management`.
- Token de acesso da Marketing API, quando existir, segue o mesmo padrão
  de cifragem já usado para a CAPI (`meta_integration_secrets`) — não
  reutilizar a tabela da CAPI (módulos isolados, `docs/ARCHITECTURE.md`
  §18).
- Nunca permitir criar, editar, pausar/ativar campanha nem alterar
  orçamento pela aplicação (somente leitura, `docs/ARCHITECTURE.md`
  §18.2).

### Google (Drive, Calendar) — fases futuras

- OAuth por usuário/agência, nunca compartilhar token entre organizações.
- Drive: só o link é persistido — nenhum arquivo passa pelo servidor do
  Qarvon OS além do necessário para exibir/validar o link.

## 4. Minimização de dados pessoais

- Clientes: não armazenar senha em texto puro (`docs/PRODUCT.md` §2) —
  se a seção "Acessos" da página do cliente precisar guardar credencial
  de terceiro (ex.: acesso a uma plataforma do cliente), cifrar como os
  tokens da Meta, nunca texto puro.
- Leads incompletos/desqualificados só são armazenados quando houver dado
  identificável com origem e autorização adequada (`docs/specs/05-crm.md`).
