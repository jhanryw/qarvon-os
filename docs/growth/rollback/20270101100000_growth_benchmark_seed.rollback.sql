-- Remove somente referências da carga inicial que ninguém tocou. Editadas, aprovadas, arquivadas ou
-- escolhidas em um modelo de performance permanecem. A coluna suggested_target e o gatilho ficam
-- (retirá-los apagaria metas sugeridas editadas; o código anterior funciona com eles).
delete from public.growth_benchmarks b
 where b.import_key like 'seed|v1|%' and b.version = 1 and not b.public_approved and b.archived_at is null
   and not exists (select 1 from public.performance_profiles p where p.benchmark_id = b.id);
