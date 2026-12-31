# Homologação (feita por você, na aplicação hospedada)

Use um número de teste, nunca o comercial de um cliente, até o passo 7. Pare no primeiro item que falhar e envie o log do app (sem tokens).

1. Migration, variáveis e deploy ([CONFIGURACAO.md](CONFIGURACAO.md)); `CONNECT_SENDING_ENABLED=false`.
2. Webhook e domínios na Meta ([CONFIGURACAO.md](CONFIGURACAO.md)); a verificação precisa passar.
3. Criar empresa "Teste Qarvon" e conectar pelo botão. Esperado: conexão "Conectada", webhooks inscritos, número listado.
4. "Diagnosticar" e "Sincronizar templates".
5. Criar um template de utilidade (e um com imagem, que valida o upload de mídia) e aguardar aprovação.
6. Ligar `CONNECT_SENDING_ENABLED=true`; em Ajustes ligar envios, manter modo de teste, colocar seu número. Enviar teste; conferir "aceita → entregue → lida". Responder pelo celular e ver em Conversas; responder pelo painel.
7. Coexistence com um número do app Business de teste: conferir selo "Coexistence", sincronizar contatos e depois histórico (até 24 h), mandar mensagem pelo celular e ver o eco. Nunca usar "Registrar número".
8. Responder "PARAR": contato deve ficar descadastrado.
9. Campanha com segmento de 2 contatos seus: estimar, iniciar, pausar, retomar, cancelar.
10. Automação de teste: simular, ligar, conferir execução, desligar.
11. "Desconectar" e reconectar.
12. Se for usar: Marketing Messages API ([CONFIGURACAO.md](CONFIGURACAO.md) §4.5) e IA com base de conhecimento, primeiro sem resposta automática.

Pontos que só a conta real confirma: formato do retorno do Embedded Signup v5, `debug_token` com token do cliente, upload de mídia do cabeçalho (a doc mostra `Authorization: OAuth`, o código envia `Bearer`), versão `v27.0`, limites e categorias de cobrança nos status.
