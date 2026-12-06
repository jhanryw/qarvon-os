-- Identificação de eventos do Google Calendar criados pelo Qarvon OS
-- para a organização de teste — SOMENTE LEITURA. Execute ANTES de
-- 02_limpeza.sql.
--
-- O Qarvon OS nunca apaga evento algum no Google Calendar
-- automaticamente (lib/scheduling/google-sync.ts só cria/atualiza/
-- cancela via Google Calendar API quando o próprio usuário cancela o
-- compromisso na UI) — a limpeza SQL (02_limpeza.sql) remove só a linha
-- em public.appointments, nunca chama a API do Google. Por isso, antes
-- de rodar a limpeza, confira manualmente no Google Calendar os eventos
-- abaixo (cada um tem google_event_id preenchido = foi criado pelo
-- Qarvon OS) e cancele-os pela interface do Google, se forem de teste.
--
-- Nunca apague um evento que NÃO apareça nesta lista — google_event_id
-- nulo significa que o compromisso nunca foi sincronizado com o Google
-- (reunião só interna) ou que o evento foi criado diretamente no Google
-- Calendar (fora do Qarvon OS) e não deve ser tocado por este
-- procedimento.
--
-- USO: cole este script inteiro no SQL Editor do Supabase Studio e
-- clique em "Run". SQL puro, sem metacomandos de psql (\set, \echo,
-- \if) — compatível com o SQL Editor.
--
-- Organização alvo definida abaixo, em um único lugar fácil de
-- conferir antes de rodar. Troque o UUID aqui se for usar este script
-- para outra organização.
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
select
  a.id as appointment_id,
  a.title,
  a.starts_at,
  a.ends_at,
  a.status,
  a.google_event_id,
  a.meet_link,
  gcc.calendar_id,
  gcc.google_email as organizador_conectado,
  a.client_id,
  a.lead_id
from public.appointments a
join org on a.organization_id = org.id
left join public.google_calendar_connections gcc on gcc.profile_id = a.owner_profile_id
where a.google_event_id is not null
order by a.starts_at;

-- Contagem resumida, para conferência rápida antes de abrir o Google
-- Calendar.
with org as (
  select '630ed71e-c5b2-4a92-9c78-470e97d2e34e'::uuid as id
)
select
  count(*) as total_eventos_sincronizados_com_google,
  count(*) filter (where status = 'CANCELLED') as ja_cancelados_no_qarvon,
  count(*) filter (where status <> 'CANCELLED') as precisam_cancelamento_manual_no_google
from public.appointments a
join org on a.organization_id = org.id
where a.google_event_id is not null;
