-- reorder_production_stages (20261205110000) atualiza a posição das
-- etapas uma de cada vez dentro da mesma transação; como
-- production_stages_organization_id_position_key (20261205090000) não é
-- deferrable, a troca de posições viola a unicidade no meio da
-- transação mesmo que o resultado final seja válido (confirmado ao
-- vivo: toda reordenação falhava). pipeline_stages já usa o padrão
-- correto (unique (pipeline_id, position) deferrable initially
-- deferred, 20260904001100) — aplicado aqui também. Nova migration em
-- vez de editar 20261205090000 porque esta já foi aplicada (CLAUDE.md
-- §4).
alter table public.production_stages
  drop constraint production_stages_organization_id_position_key;

alter table public.production_stages
  add constraint production_stages_organization_id_position_key
  unique (organization_id, position) deferrable initially deferred;
