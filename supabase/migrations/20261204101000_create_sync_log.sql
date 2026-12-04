-- Histórico e lock de sincronização (docs/specs/03-meta-marketing.md §4,
-- docs/DATABASE.md §"Fase 2"). Previne execução concorrente duplicada por
-- conta: no máximo uma linha em status RUNNING por ad_account_id, imposto
-- pelo índice único parcial abaixo (não só por disciplina de aplicação).
create table public.sync_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  ad_account_id uuid not null,

  status text not null check (status in ('RUNNING', 'SUCCESS', 'FAILED')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  error text,

  created_at timestamptz not null default now(),

  constraint sync_log_finished_after_started
    check (finished_at is null or finished_at >= started_at),
  constraint sync_log_finished_requires_terminal_status
    check (
      (status = 'RUNNING' and finished_at is null)
      or (status <> 'RUNNING' and finished_at is not null)
    ),

  constraint sync_log_ad_account_same_organization
    foreign key (ad_account_id, organization_id)
    references public.ad_accounts (id, organization_id)
);

-- Lock de concorrência: só pode existir uma sincronização RUNNING por
-- conta ao mesmo tempo (docs/specs/03-meta-marketing.md §4).
create unique index sync_log_one_running_per_ad_account
  on public.sync_log (ad_account_id)
  where status = 'RUNNING';

-- Histórico/`last_synced_at` por conta (mais recente primeiro).
create index sync_log_ad_account_id_started_at_idx
  on public.sync_log (ad_account_id, started_at desc);
