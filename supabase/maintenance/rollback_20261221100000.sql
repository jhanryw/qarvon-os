-- Reverte A3. O valor RESERVE do enum não é removível; contas desse tipo devem ser migradas antes, se existirem.
drop table if exists public.account_reconciliations;
