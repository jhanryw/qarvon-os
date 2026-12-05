-- Bug encontrado na validação ao vivo da Fase 6: signed_at estava como
-- timestamptz, mas é uma data de assinatura (sem hora relevante) — igual
-- a starts_at/ends_at, que já são `date`. Como timestamptz, o front-end
-- fazia `new Date(signed_at).toLocaleDateString()`, e dependendo do
-- timezone do navegador a data exibida ficava um dia atrasada em relação
-- à data informada no formulário (CLAUDE.md §8: evitar cálculo temporal
-- no frontend / timestamps consistentes).

alter table public.contracts
  alter column signed_at type date using signed_at::date;
