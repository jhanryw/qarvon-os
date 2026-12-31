# Revisão da migration antes da produção (30/12/2026)

Feita em Postgres 17 descartável, comparando o schema antes e depois.

| Pergunta | Resultado |
|---|---|
| Altera/remove algo existente? | Não. 0 comandos do schema anterior sumiram ou mudaram; só objetos `connect_*`. Não grava nenhuma linha |
| Proteções das 29 tabelas | RLS em todas; `anon` sem acesso; usuário logado só lê; segredos e chaves sem leitura; 7 funções só para o servidor |
| Marketing API, CRM, formulários, financeiro, notificações | Nenhuma tabela, função ou policy deles muda. Ver ressalvas |
| Campanha/automação nasce ligada? | Não: campanha é `DRAFT`, automação `active = false`, IA desligada, empresa sem envio e em modo de teste |
| Envio acidental? | Há um único ponto que chama a Meta e ele revalida as travas antes de enviar. Com `CONNECT_SENDING_ENABLED=false` nada sai |
| Rollback | [ROLLBACK.md](ROLLBACK.md); o script devolveu o schema idêntico ao anterior |

## Corrigido nesta revisão
- Excluir um cliente vinculado a uma empresa do Connect (ou um usuário responsável por conversa) falharia por chave estrangeira. Agora o vínculo é apenas removido.
- O ciclo do Connect podia atrasar a sincronização da Meta em até 40 s. Agora roda em paralelo, e só se estiver configurado.
- `connect_status_rank` deixou de ser executável por usuários.

## Ressalvas
- Testado em Postgres 17; a versão da produção não foi verificada (o script exige 15+).
- O worker do app passa a executar o Connect no mesmo processo: compartilha CPU e conexões com o restante.
