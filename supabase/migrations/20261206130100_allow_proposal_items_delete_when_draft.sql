-- A migration anterior (20261206090300) deixou proposal_items sem
-- policy de UPDATE/DELETE de propósito ("corrigir uma proposta enviada
-- é criar uma nova"). A edição de propostas em rascunho
-- (lib/proposals/mutations.ts:updateProposal, pendência registrada em
-- docs/PROGRESS.md) substitui os itens por completo (delete + insert) —
-- sem uma policy de DELETE, esse delete é um no-op silencioso sob RLS
-- (nenhum erro, nenhuma linha afetada), e o insert seguinte duplica os
-- itens. Corrigido autorizando delete/update só quando a proposta pai
-- ainda está em DRAFT — depois de enviada, continua imutável (mesmo
-- raciocínio original, agora garantido no banco, não só na aplicação).
create policy proposal_items_delete_draft_own_org
  on public.proposal_items
  for delete
  to authenticated
  using (
    organization_id = public.current_profile_organization_id()
    and exists (
      select 1 from public.proposals
      where proposals.id = proposal_items.proposal_id
        and proposals.status = 'DRAFT'
    )
  );

create policy proposal_items_update_draft_own_org
  on public.proposal_items
  for update
  to authenticated
  using (
    organization_id = public.current_profile_organization_id()
    and exists (
      select 1 from public.proposals
      where proposals.id = proposal_items.proposal_id
        and proposals.status = 'DRAFT'
    )
  )
  with check (
    organization_id = public.current_profile_organization_id()
    and exists (
      select 1 from public.proposals
      where proposals.id = proposal_items.proposal_id
        and proposals.status = 'DRAFT'
    )
  );
