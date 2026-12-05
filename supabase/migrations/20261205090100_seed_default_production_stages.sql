-- Fluxo sugerido em docs/specs/04-production.md §1, para toda organização
-- existente (mesmo padrão genérico de seed_default_pipeline_and_stages.sql
-- — nunca um UUID de organização hardcoded; idempotente).
insert into public.production_stages (organization_id, name, position)
select o.id, s.name, s.position
from public.organizations o
cross join (
  values
    ('Planejamento', 1),
    ('Roteirização', 2),
    ('Aguardando captação', 3),
    ('Produção e edição', 4),
    ('Aprovação via WhatsApp', 5),
    ('Agendado', 6),
    ('Publicado', 7)
) as s(name, position)
where not exists (
  select 1
  from public.production_stages ps
  where ps.organization_id = o.id
    and ps.position = s.position
);
