# Configuração completa (fazer de uma vez)

Siga a ordem: banco → EasyPanel → deploy → Meta → conferência. A Meta só valida o webhook com o servidor já no ar.

## 1. Banco (Supabase, SQL Editor, usuário `supabase_admin`)
1. Backup.
2. Executar uma vez `supabase/migrations/20270121100000_connect_core.sql`. Requer PostgreSQL 15+ (se for menor, para sem alterar nada). Fazer em horário calmo: cria chaves estrangeiras para `organizations`, `profiles` e `clients`, o que trava essas tabelas por um instante.
3. Executar `supabase/maintenance/06_validacao_connect.sql` (somente leitura). As 15 linhas precisam vir com `ok = true`.

## 2. EasyPanel (serviço do app → Environment)

Cole, preenchendo os vazios:
```
CONNECT_META_APP_ID=2398358101002792
CONNECT_META_APP_SECRET=
CONNECT_ES_CONFIG_ID=1704906601136744
CONNECT_WEBHOOK_VERIFY_TOKEN=
CONNECT_ENCRYPTION_KEY=
CONNECT_JOBS_SECRET=
CONNECT_SENDING_ENABLED=false
CONNECT_GRAPH_VERSION=v27.0
```

| Variável vazia | Onde obter |
|---|---|
| `CONNECT_META_APP_SECRET` | Meta → Configurações do app → Básico → Chave secreta |
| `CONNECT_WEBHOOK_VERIFY_TOKEN` | gere: `openssl rand -hex 24` |
| `CONNECT_ENCRYPTION_KEY` | gere: `openssl rand -base64 48`. Guarde em cofre: perder ou trocar obriga a reconectar todos os clientes |
| `CONNECT_JOBS_SECRET` | gere: `openssl rand -hex 32` |

Nenhuma é `NEXT_PUBLIC_`. Conferir também:
- `SUPABASE_SERVICE_ROLE_KEY` já definida e `BACKGROUND_WORKER` **diferente** de `off` (é o que processa webhooks e filas).
- `META_GRAPH_API_BASE` **não** precisa existir em produção.
- As antigas `WHATSAPP_*`, se existirem, podem ser removidas.

## 3. Deploy
Push e rebuild, depois de autorizado.

## 4. Meta for Developers
App `2398358101002792` · Portfólio `691692645193334`. Os nomes de menu podem ter mudado no painel; os valores não.

### 4.1 Configurações do app → Básico
| Campo | Valor |
|---|---|
| Domínios do app | `os.qarvon.com` |
| URL da Política de Privacidade | `https://os.qarvon.com/privacidade` (abra antes, em janela anônima) |
| Modo do app | Ativo (Live) |

### 4.2 Facebook Login for Business → Configurações
| Campo | Valor |
|---|---|
| Login OAuth do cliente | Sim |
| Login OAuth na Web | Sim |
| Forçar HTTPS | Sim |
| Login com o SDK do JavaScript | Sim |
| Domínios permitidos para o SDK do JavaScript | `https://os.qarvon.com` |
| URIs de redirecionamento do OAuth válidos | `https://os.qarvon.com/` |

### 4.3 Configuração do Embedded Signup `1704906601136744` (conferir)
Variante: WhatsApp Embedded Signup · Produtos: Cloud API + Marketing Messages API · Ativo: WhatsApp accounts · Permissões: `whatsapp_business_management`, `whatsapp_business_messaging` · Token: nunca expira · Versão: v5.

### 4.4 WhatsApp → Configuração → Webhook (objeto WhatsApp Business Account)
| Campo | Valor |
|---|---|
| URL de callback | `https://os.qarvon.com/api/connect/webhooks/meta` |
| Token de verificação | o valor de `CONNECT_WEBHOOK_VERIFY_TOKEN` |

**Antes de salvar:** se já houver um callback de outro sistema neste objeto, não substitua sem decidir o que fazer com ele. Outros objetos (Page, Instagram, Ad Account) não são afetados.

Assinar os 11 campos:
- [ ] `messages`
- [ ] `account_update`
- [ ] `history`
- [ ] `smb_app_state_sync`
- [ ] `smb_message_echoes`
- [ ] `user_preferences`
- [ ] `message_template_status_update`
- [ ] `message_template_quality_update`
- [ ] `template_category_update`
- [ ] `phone_number_quality_update`
- [ ] `phone_number_name_update`

### 4.5 Marketing Messages API (opcional, pode ficar para depois)
Aceitar os termos em WhatsApp → Início rápido (ou no WhatsApp Manager da conta). No Connect, "Diagnosticar" deve mostrar `ONBOARDED`. Não vale para números em Coexistence.

### Não alterar
Nada de Marketing API, Pixel ou API de Conversões.

## 5. Conferência
1. `https://os.qarvon.com/api/connect/webhooks/meta` sem parâmetros responde 403.
2. `/connect` como ADMIN abre sem aviso de variável faltando e com o aviso "Envios desligados no servidor".
3. O painel da Meta aceita o webhook.
4. Seguir a [homologação](HOMOLOGACAO.md). Só nela mude `CONNECT_SENDING_ENABLED` para `true`.

Cron opcional de reserva (a cada 5 min):
```bash
curl -fsS -X POST https://os.qarvon.com/api/jobs/connect -H "Authorization: Bearer $CONNECT_JOBS_SECRET"
```

Para desfazer: [ROLLBACK.md](ROLLBACK.md). Cada cliente cadastra o próprio meio de pagamento no WhatsApp Manager.
