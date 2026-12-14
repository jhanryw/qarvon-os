-- Aportes, empréstimos, amortizações e distribuição de lucros movimentam caixa
-- mas ficam fora da DRE. Sozinha: valor novo de enum só vale após o commit.
alter type public.financial_category_dre_group add value if not exists 'NON_OPERATING';
