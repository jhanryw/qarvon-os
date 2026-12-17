-- Novo modo de valor da conversão Meta: FIRST_PAYMENT = valor do primeiro pagamento
-- confirmado do cliente (o negócio fechado deixa de reportar Purchase com o TCV).
-- ALTER TYPE ... ADD VALUE não pode ser usado na mesma transação em que o valor é
-- referenciado: execute este arquivo SOZINHO (uma execução no SQL Editor).
-- Pré-validação: select unnest(enum_range(null::public.meta_conversion_value_mode));  -- MRR, TCV
-- Recuperação: valores de enum não são removíveis; basta não selecionar FIRST_PAYMENT.
alter type public.meta_conversion_value_mode add value if not exists 'FIRST_PAYMENT';
