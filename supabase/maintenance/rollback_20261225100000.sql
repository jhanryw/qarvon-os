-- Reverte C1. APAGA benchmarks e simulações salvas: exporte antes (\copy ... to csv).
drop function if exists public.duplicate_growth_simulation(uuid), public.save_growth_simulation(uuid, text, uuid, text, text, text, text, jsonb, jsonb, uuid[]),
  public.archive_growth_benchmark(uuid, boolean), public.upsert_growth_benchmark(uuid, jsonb), public._growth_actor(boolean);
drop table if exists public.growth_simulations;
drop table if exists public.growth_benchmarks;
