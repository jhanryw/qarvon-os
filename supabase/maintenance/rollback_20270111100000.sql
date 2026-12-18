drop function if exists public.delete_lead_permanently(uuid, text);
grant delete on public.lead_stage_history, public.lead_activities, public.lead_submissions, public.lead_attribution,
  public.deals, public.conversion_events, public.leads to authenticated;
-- get_lead_deletion_blockers mantém a versão ampliada (compatível); lead_deletion_audit é preservada de propósito.
