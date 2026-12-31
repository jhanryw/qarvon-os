# Rollback

Do mais leve ao mais completo.

1. **Parar envios, sem deploy:** botão "Bloquear todos os envios" em `/connect`.
2. **Parar envios no servidor:** `CONNECT_SENDING_ENABLED=false` e reiniciar.
3. **Parar de receber eventos:** remover a assinatura do webhook no painel da Meta. A Meta reentrega por até 7 dias enquanto a URL responder erro; desassinar descarta.
4. **Voltar o código:** reverter o commit do Connect e fazer novo deploy. As tabelas `connect_*` podem ficar; nada mais depende delas. Faça este passo antes do 5.
5. **Remover o banco (apaga todos os dados do Connect):** após backup, executar `supabase/maintenance/rollback_20270121100000.sql` como `supabase_admin`.

Antes do passo 5, use "Desconectar" em cada conta, para desinscrever o app e apagar os tokens. Os ativos continuam sendo do cliente.
