# WhatsApp Cloud API — configuração, homologação e App Review

App Meta: Qarvon OS (`2398358101002792`), Independent Tech Provider. Permissões: `whatsapp_business_messaging` e `whatsapp_business_management`.

Telas (ADMIN): **Configurações → Integrações → WhatsApp** (`/configuracoes/integracoes/whatsapp`) e a aba **Templates**.

## 1. Banco

Aplicar no Supabase (como `supabase_admin`), depois de conferir o destino da conexão:

```bash
psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/20270120100000_whatsapp_messages.sql
```

Antes de publicar a `main`, conferir também as demais pendências de `docs/MIGRATIONS_PENDENTES.md`.

## 2. Variáveis no EasyPanel

Serviço do Qarvon OS → **Environment** → adicionar → **Deploy**. São lidas em execução: não precisam ser build args. Nenhuma leva `NEXT_PUBLIC_`.

| Variável | Onde obter |
|---|---|
| `WHATSAPP_GRAPH_API_VERSION` | `v25.0` |
| `WHATSAPP_PHONE_NUMBER_ID` | App Dashboard → WhatsApp → API Setup (`929166433624379`) |
| `WHATSAPP_BUSINESS_ACCOUNT_ID` | Mesma tela, "WhatsApp Business Account ID" |
| `WHATSAPP_ACCESS_TOKEN` | Ver abaixo |
| `WHATSAPP_TEST_RECIPIENT` | Número autorizado, só dígitos com DDI (o mesmo cadastrado na API Setup) |
| `WHATSAPP_ORGANIZATION_ID` | A própria tela do WhatsApp mostra o ID quando a variável está vazia |

**Token.** O da tela API Setup dura 24 h (serve para o primeiro teste). Para a gravação e a homologação, use um token de usuário de sistema:
Configurações do negócio → Usuários → Usuários do sistema → criar/escolher um **só para o WhatsApp** → atribuir o app e a conta do WhatsApp →
Gerar token com `whatsapp_business_messaging` e `whatsapp_business_management`. Não altere o token nem o App Secret da Marketing API.
Cole o token somente no EasyPanel.

## 3. Homologação (na aplicação publicada)

1. Status mostra "Conectado à Graph API", o número de teste e a conta.
2. Enviar `hello_world` (`en_US`) → aparece "aceita pela Meta" com o `wamid`, e a mensagem chega ao celular.
3. O envio aparece no histórico.
4. Aba Templates: a lista carrega; criar um template; "Atualizar status".

Erros comuns: `190` token expirado · `131030` número não autorizado na API Setup · `10`/`200` token sem permissão ou sem acesso à conta ·
`132001` template inexistente no idioma · `133010` número não registrado.

## 4. Chamadas de teste exigidas

As páginas de Tech Provider não listam chamadas específicas. A documentação geral de App Review pede ao menos **uma chamada bem-sucedida por
permissão**, nos 30 dias anteriores ao envio; o registro pode levar até 2 dias, e o botão "Request advanced access" fica desabilitado até lá.

| Permissão | Chamada | Como gerar na tela |
|---|---|---|
| `whatsapp_business_messaging` | `POST /{PHONE_NUMBER_ID}/messages` | Enviar mensagem de teste |
| `whatsapp_business_management` | `GET /{WABA_ID}/message_templates` | Abrir a aba Templates |
| `whatsapp_business_management` | `POST /{WABA_ID}/message_templates` | Submeter um template |

Faça as chamadas **já**, antes de gravar, para o contador começar.

## 5. Vídeos

Um vídeo por permissão, sem misturar. A tela está em português: adicionar legendas em inglês. Nunca mostrar token, EasyPanel ou `.env`.

### Vídeo 1 — `whatsapp_business_messaging`
Enquadrar o navegador e o WhatsApp Web (ou o celular) do destinatário.
1. Qarvon OS logado → Configurações → WhatsApp. *"Qarvon OS admin, WhatsApp integration."*
2. Mostrar status, número de teste, destinatário e template `hello_world` com a prévia.
3. Clicar em **Enviar mensagem de teste**. *"The message is sent from our app via the official Cloud API."*
4. Mostrar o ID retornado e o histórico.
5. Sem cortar, mostrar a mensagem chegando no WhatsApp.

### Vídeo 2 — `whatsapp_business_management`
1. Configurações → WhatsApp → Templates. Mostrar a lista.
2. Criar `appointment_confirmation`, `en_US`, `UTILITY`, corpo `Hi {{1}}, your meeting with Qarvon is confirmed. See you soon!`, exemplo `Ana`.
   (Selecionar **English (US)** no idioma.)
3. Mostrar a prévia e **Submeter template à Meta**.
4. Mostrar o ID e o status retornados, o template na lista e **Atualizar status**.

## 6. Textos para o formulário (em inglês, ajustar se necessário)

**whatsapp_business_messaging**
> Qarvon OS is the platform we use to manage client communication. Businesses we onboard will send pre-approved WhatsApp template messages
> (such as appointment confirmations and service updates) to their own customers who opted in. The video shows an administrator sending a
> template message from our app and the message being received in WhatsApp.

**whatsapp_business_management**
> We use this permission to access the WhatsApp Business Accounts of businesses we onboard: reading the account and phone number status, and
> creating, listing and checking the review status of message templates on their behalf. The video shows a template being created and submitted
> from our app.

## 7. Antes de enviar

- App: ícone, categoria, **URL da política de privacidade** (pública e citando o WhatsApp) e tratamento de dados preenchidos.
- Pedir só as duas permissões.
- Confirmar que o envio real funcionou (seção 3). Enviar o formulário: rascunho não é analisado.

## 8. Limites desta versão

Sem webhooks (não há status de entrega/leitura nem recebimento), sem Embedded Signup, uma única conexão, só variáveis de texto no corpo.
Templates `AUTHENTICATION`, mídia e botões dinâmicos não são suportados. Antes de atender clientes reais: webhooks, consentimento/opt-out e
tokens por cliente.

Referências: [Tech Providers](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/get-started-for-tech-providers/) ·
[App Review do WhatsApp](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/app-review/) ·
[Guia de submissão](https://developers.facebook.com/documentation/resp-plat-initiatives/individual-processes/app-review/submission-guide)
