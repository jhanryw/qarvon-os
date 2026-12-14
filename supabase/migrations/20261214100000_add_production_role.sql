-- B13. Precisa ser executada (e commitada) ANTES da 20261214100100:
-- um valor novo de enum não pode ser usado na transação que o cria.
alter type public.user_role add value if not exists 'PRODUCTION';
