-- Construtor avançado de relatórios (ETAPA 4,
-- docs/specs/03-meta-marketing.md §7) — persistência de modelos
-- personalizados e do modelo padrão por conta de anúncio. Não existia
-- nenhuma tabela de relatórios/templates/histórico antes desta migration
-- (confirmado em types/database.ts) — nenhum histórico de relatórios
-- GERADOS é criado aqui: a especificação só exige preservar um mecanismo
-- de histórico SE um já existisse, e nenhum existe; construir um agora
-- seria escopo não solicitado (CLAUDE.md §3).
--
-- `config` é JSONB com a ReportBuilderConfig inteira (bloco/métricas/
-- ranking/período/etc. — lib/meta-marketing/report-builder/types.ts) em
-- vez de colunas próprias por campo: a configuração é um documento
-- hierárquico que evolui junto com a UI (ex.: incorporar conversões
-- personalizadas no futuro sem reconstruir o módulo, requisito explícito
-- da ETAPA 4 §1) — normalizar cada campo em colunas obrigaria uma
-- migration a cada novo campo de configuração.
create table public.report_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  -- null = modelo disponível para qualquer conta do cliente/organização;
  -- preenchido = modelo (e "padrão") específico de uma conta.
  ad_account_id uuid,
  name text not null,
  config jsonb not null,
  is_default boolean not null default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint report_templates_name_not_blank check (btrim(name) <> ''),

  constraint report_templates_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id)
);

create trigger report_templates_set_updated_at
  before update on public.report_templates
  for each row
  execute function public.set_updated_at();

create index report_templates_organization_id_idx
  on public.report_templates (organization_id);

create index report_templates_ad_account_id_idx
  on public.report_templates (ad_account_id);

-- Um único modelo padrão por conta de anúncio (requisito explícito:
-- "definir um modelo padrão por conta de anúncio") — índice único parcial
-- em vez de constraint de aplicação, para nunca depender só do frontend
-- para essa garantia (CLAUDE.md §4/§9). Um modelo padrão "global"
-- (ad_account_id null) não é restringido aqui: cada conta sem padrão
-- próprio pode cair em um padrão global sem ambiguidade de qual usar
-- (a aplicação sempre prioriza o padrão específico da conta sobre o
-- global).
create unique index report_templates_one_default_per_account
  on public.report_templates (ad_account_id)
  where is_default and ad_account_id is not null;

alter table public.report_templates enable row level security;

create policy report_templates_select_own_org
  on public.report_templates
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy report_templates_insert_own_org
  on public.report_templates
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy report_templates_update_own_org
  on public.report_templates
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy report_templates_delete_own_org
  on public.report_templates
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());
