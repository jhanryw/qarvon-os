-- Catálogo inicial de serviços (docs/specs/02-clients.md §2), genérico
-- para toda organização existente e idempotente — mesmo padrão de
-- 20260906090800_seed_lead_source_landing_page.sql.
insert into public.service_types (organization_id, name, active)
select id, service_name, true
from public.organizations
cross join (
  values
    ('Gestão de tráfego pago'),
    ('Social media'),
    ('Produção audiovisual'),
    ('Design'),
    ('Outros serviços avulsos')
) as seed (service_name)
on conflict (organization_id, name) do nothing;
