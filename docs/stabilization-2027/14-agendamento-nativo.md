# Agendamento nativo (substitui o Cal.com nos formulários)

## Fluxo
Formulário concluído → respostas **já persistidas** (`/api/forms/progress`, só confirma após gravar) → o navegador chama `/api/forms/schedule` → o servidor emite um **token opaco** ligado à própria sessão (`booking_session_links`, hash HMAC, 14 dias) → redireciona para `/agendar/<tipo>?s=<token>` no mesmo domínio (`form.qarvon.com`). Sem tela de "98%", sem Cal.com. O token não carrega dados pessoais; só vale para o tipo para o qual foi emitido; nome/e-mail/WhatsApp vêm do servidor (`get_booking_session_context`).

O mesmo link funciona sozinho (`/agendar/<tipo>`): pede só nome e e-mail (WhatsApp opcional) e cria/reaproveita o lead (origem "Agendamento online").

Confirmar horário (`POST /api/booking/book`): revalida no servidor com dados frescos (OS + Google) → RPC `create_public_booking` (lock por responsável, checa duração/antecedência/horizonte/conflito+intervalos/limite diário, idempotente por `idempotencyKey`) → cria o compromisso em `appointments` + `public_bookings` → lead avança até "Reunião Agendada" (nunca recua) → `syncBooking` cria o evento no Google (id determinístico = id da reserva; 409 adota o existente), com o e-mail do visitante como participante e `sendUpdates=all` (convite enviado **pelo Google**, sem Resend), Meet quando online → `Schedule` da Meta só depois da reserva existir (dedupe por `event_id` da sessão).

## Estados (nunca afirmam o que não ocorreu)
- Reserva: `CONFIRMED` | `CANCELLED` (+ "Reagendado" quando `reschedule_count > 0`).
- Convite/Google: `PENDING` (sincronização pendente) | `SYNCED` | `FAILED` (motivo em `sync_error`) | `NOT_REQUIRED`.
- Falha do Google não desfaz a reserva: o horário continua bloqueado e a tela do visitante diz que o convite ainda não foi enviado. Recuperação: Agenda → **Agendamentos online** → "Reenviar ao Google" (idempotente).
- Se o responsável tem Google conectado e a consulta de disponibilidade falha (ou a conexão foi revogada), **nenhum horário é oferecido** ("temporariamente indisponível"). Sem conexão nenhuma: oferece só com a ocupação do OS e a reserva fica `FAILED` ("sem Google conectado") — o painel mostra o aviso.

## Cancelar / reagendar
Link reutilizável `/agendar/gerenciar/<token>` (token derivado do segredo do servidor + tipo + chave de idempotência; vai na descrição do evento do Google e na tela de confirmação). Reagendar atualiza **o mesmo** compromisso e **o mesmo** evento (sem duplicar) e o Google notifica o participante; cancelar apaga o evento (notifica). Cancelar/editar pelo OS (Agenda) também sincroniza o evento e atualiza o estado. Eventos ficam em `public_booking_events`.

## Migration (única desta rodada)
`supabase/migrations/20270110100000_native_booking.sql` — aditiva (tabelas novas, funções, 1 gatilho em `appointments`). Ordem: aplicar **depois** de `20270109100000`.
1. Pré: nada pendente além desta (as anteriores até 20270109 já aplicadas; validação 91/91).
2. Aplicar: cole o conteúdo do arquivo no SQL Editor e execute; depois `notify pgrst, 'reload schema';`.
3. Pós: `supabase/maintenance/12_validacao_20270110_agendamento.sql` (esperado: nenhuma linha `f`).
4. Recuperação: `supabase/maintenance/rollback_20270110100000.sql` (apaga reservas/tipos/links; mantém compromissos e leads).
Testado em Postgres 17 descartável: `supabase/tests/database/native_booking.sql` (36 verificações) e concorrência real `supabase/tests/harness/concurrency_booking.sh` (2ª sessão espera o lock e falha com `SLOT_UNAVAILABLE`; 1 compromisso).

## Configuração externa / variáveis
- Já existentes e necessárias: `INTEGRATION_TOKEN_PEPPER` (hash/derivação dos tokens — **trocá-lo invalida os links de gerenciar**), `GOOGLE_TOKEN_ENCRYPTION_KEY`, `GOOGLE_OAUTH_*`, `PUBLIC_FORMS_HOST` (padrão `form.qarvon.com`).
- Opcional: `PUBLIC_BOOKING_BASE_URL` (padrão `https://$PUBLIC_FORMS_HOST`). `APP_BASE_URL` deixou de ser usado por este fluxo.
- DNS/TLS de `form.qarvon.com` já estão ok; as rotas `/agendar/*` e `/api/booking/{slots,book,manage}` agora são servidas nesse host (lista fechada em `isPublicBookingPath`; todo o resto continua 404 lá).
- Google: escopo atual `calendar.events` + `userinfo.email`. Ele cobre criar/editar/apagar eventos, participantes e `sendUpdates`. A consulta `freeBusy` **não foi confirmada** com esse escopo isolado: use **Agenda → Tipos → "Verificar Google"** (faz uma consulta real e não expõe tokens). Se responder erro de permissão, adicione `https://www.googleapis.com/auth/calendar.freebusy` em `GOOGLE_CALENDAR_SCOPES` (`lib/google/oauth.ts`), faça o deploy e cada responsável **reconecta o Google** em Configurações → Agenda (e a tela de consentimento do Google precisa listar o escopo).

## Checklist de homologação (aplicação hospedada)
1. Aplicar a migration e a validação. 2. Agenda → Tipos de agendamento: criar "Reunião comercial Qarvon" (30 min, responsável = você, horários, intervalo de segurança); "Verificar Google". 3. Formulário Porcelanato: **nova versão** → Agendamento = nativo + tipo → publicar. 4. Abrir `https://form.qarvon.com/agendar/<tipo>` direto e reservar (convite chega por e-mail; evento no seu Google; compromisso na Agenda). 5. Preencher o formulário: ao concluir, vai direto aos horários com nome/telefone já preenchidos; **Respostas** mostra a submissão e, depois, "Reunião confirmada". 6. Fechar a página de horários sem agendar: Respostas mostra "Abriu a agenda, não agendou"; o lead permanece no CRM. 7. Reagendar e cancelar pelo link `/agendar/gerenciar/...` e pelo OS; conferir o Google (mesmo evento, sem duplicar). 8. Bloquear o Google (desconectar) e abrir o link: deve dizer "indisponível", sem horários. 9. Forms → Analytics: funil de agendamento. 10. Meta (se `FORMS_META_EVENTS_ENABLED=true`): `Schedule` só após a reunião confirmada.

## Diagnóstico do caso Porcelanato
Rode `supabase/maintenance/13_diagnostico_forms_submissao.sql` (somente leitura; já contém o `session_id` informado) e envie o resultado. Ele mostra: formulário/versões e o `scheduling` publicado, se a sessão existe (status/organização/versão/lead), eventos e falhas de ingestão, usuários da mesma organização (papel/ativo), policies/privilégios de `form_sessions`, marcos Meta e o volume recente. Causa **não** confirmada sem esse resultado; o código mostra que o navegador só avança depois de `success: true` do servidor (gravação confirmada) e que Respostas lê `form_sessions` por RLS (ADMIN/SALES da mesma organização).

## Atualização — rodada 7

- **Escopos Google** (`lib/google/oauth.ts`): `calendar.events` (criar/alterar/cancelar eventos, participantes, `sendUpdates=all`, Meet), `calendar.freebusy` (freebusy.query sem ler detalhes) e `userinfo.email`. **Reconexão obrigatória** de cada responsável após o deploy (Configurações → Integrações → Google → Reconectar); sem ela o freebusy pode falhar e, por regra, nenhum horário é oferecido (`AVAILABILITY_UNVERIFIABLE`). Confirme na tela de consentimento do Google Cloud que o escopo `calendar.freebusy` está listado (se o app estiver em "Testing", adicione-o; em produção com escopo sensível pode exigir verificação).
- **Rate limit compartilhado**: `rate_limit_hit` (Postgres, só service_role) usado em `/api/booking/*`; cai para memória se o banco falhar. Incluído na migration 20270110 (ainda não aplicada).
- **Links de gestão**: cancelar/remarcar são recusados depois do início da reunião (link expirado). Token de 256 bits (só o hash fica no banco); resposta única `LINK_INVALID` para inexistente/expirado (sem enumeração).
- **Observabilidade do Forms**: falhas de resolução de versão/lookup agora gravam em `form_ingest_failures` (`lookup_error`, `version_not_resolved`), antes silenciosas.
- **Dependências**: `npm audit fix` (sem `--force`, `package.json` intacto) → 0 vulnerabilidades (completo e `--omit=dev`).
