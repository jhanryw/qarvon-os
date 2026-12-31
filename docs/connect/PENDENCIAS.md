# Pendências (atualizado em 30/12/2026)

O sistema **não está homologado**: nada foi testado contra a Meta, o SGA ou o ERP reais.

## Dependem de você
1. Autorizar push e deploy.
2. Backup e aplicar `20270121100000_connect_core.sql` ([CONFIGURACAO.md](CONFIGURACAO.md)).
3. Definir as variáveis `CONNECT_*` e guardar a chave de cifra em cofre.
4. Configurar domínios e webhook na Meta, conferindo antes se já existe callback no objeto WhatsApp ([CONFIGURACAO.md](CONFIGURACAO.md)).
5. Executar a [homologação](HOMOLOGACAO.md).
6. Cada cliente cadastrar o próprio meio de pagamento.
7. SGA: enviar documentação da API, ambiente de teste e credenciais (e autorização caso seja preciso alterar algo nele). Até lá o conector responde "pendente" e o lembrete de vencimento não é enviado para contatos de origem SGA sem confirmação de pagamento.
8. Santtorini: dar acesso ao repositório do ERP para escrever o adaptador ([API.md](API.md)).
9. IA (opcional): escolher provedor/modelo, informar chave na tela e escrever a base de conhecimento.

## Limitações conhecidas
- "Notificar equipe" e alertas de template ficam na conversa e na auditoria; não geram push.
- Sem login para o cliente final: a equipe Qarvon opera.
- Sem cadastro manual de chave de tarifa da Meta: custo é o que você informar, sempre rotulado como estimativa.
- Limite de taxa da API em memória (uma instância).
- Vazão de envio por processo em torno de 20 mensagens/s.
- Prévia de segmento considera até 1.000 itens da lista de supressão (o envio revalida cada contato).
- Contas com muitos milhares de contatos: segmentação é calculada na aplicação; medir antes de crescer.
