-- Remove as policies de INSERT diretas em receivable_payments e
-- payable_payments. Elas existiam desde a criação das tabelas
-- (20261207100100/100200), quando registerReceivablePayment/
-- registerPayablePayment ainda inseriam a linha diretamente pelo
-- client autenticado (sem lock nenhum). A migration
-- 20261209110000_atomic_payment_registration_rpcs.sql substituiu esse
-- fluxo por duas RPCs SECURITY DEFINER (register_receivable_payment,
-- register_payable_payment) que fazem "select ... for update" antes de
-- validar e gravar, serializando pagamentos concorrentes. RPCs
-- SECURITY DEFINER ignoram RLS (rodam como o dono da função), então
-- não precisam de policy nenhuma para funcionar.
--
-- Deixar a policy de INSERT ativa depois dessa migração era um risco
-- real: qualquer usuário autenticado continuava podendo inserir uma
-- linha em receivable_payments/payable_payments diretamente via
-- PostgREST, contornando completamente o lock e a validação da RPC —
-- a mesma falha de atomicidade que a migração anterior corrigiu,
-- reaberta por um caminho de escrita paralelo. Encontrado na revisão
-- de segurança da Etapa 5 (docs/DECISIONS.md #68).
--
-- Mesmo padrão já usado em lead_stage_history (escrita só pela função
-- transacional move_lead_to_stage, nenhuma policy de INSERT direta).

drop policy if exists receivable_payments_insert_own_org on public.receivable_payments;
drop policy if exists payable_payments_insert_own_org on public.payable_payments;
