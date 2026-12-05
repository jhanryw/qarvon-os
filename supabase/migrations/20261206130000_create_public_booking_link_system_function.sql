-- Variante de create_public_booking_link chamável sem sessão de usuário
-- autenticada: disparada pelo próprio endpoint de intake do formulário
-- (app/api/integrations/leads/route.ts, service role) logo após a
-- criação de um lead qualificado, para automatizar "formulário →
-- qualificação → link de agendamento" (docs/specs/06-scheduling.md).
-- A função original (create_public_booking_link) continua existindo e
-- é a usada pelo botão manual do CRM ("Gerar link de agendamento"),
-- preservado como alternativa explícita.
--
-- Diferença de segurança: não depende de auth.uid() (não existe nesse
-- contexto) — organization_id vem direto do lead, nunca de parâmetro do
-- chamador, mesmo princípio de create_lead_from_integration. Só
-- service_role pode executar (revogado de authenticated/anon/public);
-- quem chama já passou pela autenticação por token de integração no
-- TypeScript antes de chegar aqui.
create or replace function public.create_public_booking_link_system(
  p_lead_id uuid,
  p_token_hash text,
  p_expires_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_id uuid;
begin
  select organization_id into v_organization_id from public.leads where id = p_lead_id;
  if v_organization_id is null then
    perform public.raise_qarvon_error('QARVON_LEAD_NOT_FOUND');
  end if;

  insert into public.public_booking_links (organization_id, lead_id, token_hash, expires_at)
  values (v_organization_id, p_lead_id, p_token_hash, p_expires_at)
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function public.create_public_booking_link_system(uuid, text, timestamptz) from public;
revoke execute on function public.create_public_booking_link_system(uuid, text, timestamptz) from anon;
revoke execute on function public.create_public_booking_link_system(uuid, text, timestamptz) from authenticated;
grant execute on function public.create_public_booking_link_system(uuid, text, timestamptz) to service_role;
