-- Fase 6 (Contratos, docs/specs/06-contracts.md): modelos reutilizáveis de
-- contrato. Um "modelo" é um conjunto ordenado de cláusulas com texto fixo
-- (redação jurídica já em uso pela Qarvon) e placeholders {{campo}} para os
-- dados que variam por contrato (contratante, valores, prazo). O texto das
-- cláusulas em si nunca contém dado de cliente real — só placeholders.
create table public.contract_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name text not null,
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contract_templates_name_not_blank check (length(trim(name)) > 0),
  constraint contract_templates_organization_id_name_key unique (organization_id, name),
  -- Alvo da FK composta em contracts.template_id.
  constraint contract_templates_id_organization_id_key unique (id, organization_id)
);

create trigger contract_templates_set_updated_at
  before update on public.contract_templates
  for each row
  execute function public.set_updated_at();

-- Cláusulas do modelo, em ordem. "body" é o texto da cláusula com
-- placeholders ({{contratante_razao_social}}, {{valor_mensal}} etc.) —
-- substituídos no momento de gerar a minuta (lib/contracts), nunca
-- armazenados já preenchidos no modelo.
create table public.contract_template_sections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  template_id uuid not null,
  position integer not null,
  heading text not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint contract_template_sections_heading_not_blank check (length(trim(heading)) > 0),
  constraint contract_template_sections_position_non_negative check (position >= 0),
  constraint contract_template_sections_template_same_organization
    foreign key (template_id, organization_id)
    references public.contract_templates (id, organization_id),
  constraint contract_template_sections_template_position_key
    unique (template_id, position)
);

create trigger contract_template_sections_set_updated_at
  before update on public.contract_template_sections
  for each row
  execute function public.set_updated_at();

create index contract_template_sections_org_template_idx
  on public.contract_template_sections (organization_id, template_id);

alter table public.contract_templates enable row level security;
alter table public.contract_template_sections enable row level security;

create policy contract_templates_select_own_org
  on public.contract_templates
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy contract_templates_insert_own_org
  on public.contract_templates
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy contract_templates_update_own_org
  on public.contract_templates
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy contract_template_sections_select_own_org
  on public.contract_template_sections
  for select
  to authenticated
  using (organization_id = public.current_profile_organization_id());

create policy contract_template_sections_insert_own_org
  on public.contract_template_sections
  for insert
  to authenticated
  with check (organization_id = public.current_profile_organization_id());

create policy contract_template_sections_update_own_org
  on public.contract_template_sections
  for update
  to authenticated
  using (organization_id = public.current_profile_organization_id())
  with check (organization_id = public.current_profile_organization_id());

create policy contract_template_sections_delete_own_org
  on public.contract_template_sections
  for delete
  to authenticated
  using (organization_id = public.current_profile_organization_id());
