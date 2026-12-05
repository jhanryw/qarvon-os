# Qarvon OS — Configuração do Resend (e-mail transacional)

**Decisão do proprietário: Resend não é utilizado na V1** (`docs/DECISIONS.md`).
Este documento existe para quando/se essa decisão mudar — não é um
bloqueio para a entrada em operação. A integração é **efetivamente
opcional**: nenhum fluxo do Qarvon OS depende de e-mail para funcionar.

- **Convite de usuário** (`/configuracoes/equipe`) não depende de SMTP
  nem de Resend — usa `admin.auth.admin.generateLink`, que só gera o
  link de ativação; o ADMIN copia e envia manualmente (WhatsApp, etc.).
  Nenhuma senha padrão é usada em nenhum ponto do fluxo.
- **Convidados de reunião** (lead com e-mail cadastrado) são notificados
  pela **notificação nativa do Google Calendar** (`sendUpdates=all` em
  `lib/google/calendar.ts`) na criação, atualização e cancelamento do
  evento — sem depender de e-mail próprio.
- **Links de cancelamento/reagendamento** (`/agendar/cancelar/[token]`,
  `/agendar/reagendar/[token]`) são acessíveis diretamente pela URL,
  nunca apenas através do e-mail — funcionam independentemente do
  Resend estar configurado.
- **Lembretes personalizados de reunião por e-mail ficam fora da V1**
  (decisão explícita do proprietário) — não implementados.

Guia operacional para ativar o envio real de e-mails de agendamento
(confirmação, cancelamento, reagendamento — `lib/scheduling/email.ts`,
chamado por `lib/scheduling/public-booking.ts` e `lib/events/dispatch.ts`),
caso essa decisão mude no futuro.

## 1. Estado atual (antes de configurar)

Sem `RESEND_API_KEY`/`SCHEDULING_EMAIL_FROM`, `sendBookingEmail()` nunca
falha o fluxo de agendamento (o compromisso já fica confirmado no Qarvon
OS independentemente do e-mail) — apenas registra um `console.warn` com
a presença do destinatário e o assunto, **nunca o corpo do e-mail nem o
endereço completo**, porque o corpo contém o link de cancelamento/
reagendamento com o token de ação em texto puro (um bearer token que
cancela/reagenda o compromisso de outra pessoa — nunca deve ir a um
log). Corrigido nesta etapa: a versão anterior registrava o `bodyText`
completo nesse log.

## 2. Criar a conta e verificar o domínio

1. Criar conta em https://resend.com.
2. Em **Domains**, adicionar o domínio de envio da Qarvon (ex.:
   `qarvon.com` ou um subdomínio dedicado como `mail.qarvon.com` —
   recomendado usar um subdomínio dedicado para não afetar a reputação do
   domínio principal).
3. Adicionar os registros DNS que o Resend solicitar (SPF, DKIM, e
   opcionalmente DMARC) no provedor de DNS da Qarvon. A verificação do
   domínio é automática depois de propagados (minutos a poucas horas).
4. Criar uma **API Key** com permissão de envio (`Sending access`), não a
   permissão administrativa completa da conta.

## 3. Variáveis de ambiente no EasyPanel

| Variável | Valor |
|---|---|
| `RESEND_API_KEY` | API Key criada no passo 2.4. |
| `SCHEDULING_EMAIL_FROM` | Endereço de envio no domínio verificado, ex. `agenda@mail.qarvon.com`. Precisa ser exatamente um endereço do domínio verificado — o Resend rejeita (`response.ok === false`) um remetente de domínio não verificado. |

Sem qualquer uma das duas, a aplicação nunca afirma ter enviado um
e-mail — apenas loga a tentativa (ver seção 1). Isso é intencional
(CLAUDE.md §1 — nunca inventar uma integração funcionando sem
credenciais reais).

## 4. Fluxos que disparam e-mail

| Fluxo | Disparado em |
|---|---|
| Confirmação de agendamento | `lib/scheduling/public-booking.ts` (criação do compromisso pela agenda pública). |
| Cancelamento | `lib/events/dispatch.ts`, reagindo ao evento de domínio de cancelamento. |
| Reagendamento | `lib/events/dispatch.ts`, reagindo ao evento de domínio de reagendamento. |
| Lembrete | **Fora da V1** (decisão explícita do proprietário) — não implementado. |

## 5. Testes manuais (VPS)

1. Configurar as duas variáveis no EasyPanel e redeploy.
2. Em `/configuracoes/integracoes`, confirmar que "Resend" aparece como
   configurado — o card nunca afirma "testado" aqui, porque não existe
   tabela de log de envios (ver nota abaixo).
3. Criar um agendamento de teste pela agenda pública com um e-mail real
   acessível — confirmar o recebimento do e-mail de confirmação.
4. Cancelar esse agendamento — confirmar o e-mail de cancelamento.
5. Criar outro agendamento de teste e reagendá-lo — confirmar o e-mail de
   reagendamento.
6. Verificar no painel do Resend (**Logs**) que os três envios aparecem
   como entregues, sem bounce.
7. Testar deliberadamente com `SCHEDULING_EMAIL_FROM` apontando para um
   domínio não verificado — confirmar que o sistema registra o erro do
   provedor (status HTTP, sem o corpo do payload) e segue sem falhar o
   agendamento.

## 6. Nota sobre diagnóstico

`/configuracoes/diagnostico` e `/configuracoes/integracoes` reportam
Resend apenas como "credencial configurada" (presença de env vars) —
nunca como "testado" ou "último envio bem-sucedido", porque não existe
hoje uma tabela de log de envios de e-mail no banco. Se um histórico de
envios (sucesso/falha) se tornar necessário, isso é uma decisão de
escopo nova (nova tabela + migration), não implementada nesta etapa.

Esta integração não foi validada em produção até confirmação do
proprietário nos passos acima.
