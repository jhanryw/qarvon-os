# PWA e notificações push (Incremento 4)

## O que há
- App instalável (manifest, ícones, service worker) anunciado só nos layouts do OS e do login.
- Central em `/notificacoes`: filtros, marcar como lida, reconhecer, adiar 24 h, arquivar; contador no menu e no ícone.
- Preferências por pessoa: categorias, ocultar detalhes na tela bloqueada (ligado por padrão), silêncio.
- Perfis destinatários: ADMIN e SALES ativos.

## Fluxo
O job `meta-marketing-sync` ganhou a última etapa: eventos de verba, alertas (desempenho crítico, gasto sem resultado, falha de sincronização) e relatório diário → `notifications` (única por pessoa e condição) → `push_deliveries`.
- Desempenho e sincronização: no máximo um aviso por condição por dia. Verba: um por evento (`ad_budget_events`).
- Envio com reserva atômica; 3 tentativas; 404/410 revogam o aparelho; vence em 24 h; lido antes do envio não é enviado.
- Silêncio segura o envio; verba crítica passa.
- **A frequência do push é a do job** (hoje de hora em hora). O resumo sai na primeira execução após o horário do relatório (padrão 08:00).

## Segurança e privacidade
- Service worker guarda somente `/offline.html`. Nenhuma página, API, dado ou credencial.
- Endereço de push só dos serviços conhecidos (Google, Apple, Mozilla, Microsoft).
- Chaves do aparelho não são legíveis pelo navegador; vínculo feito por função que usa a sessão; sair revoga o aparelho.
- `/sw.js`, manifest e offline: só no domínio administrativo (404 nos domínios de formulários e calculadora).

## Implantação
1. Backup. 2. Aplicar `supabase/migrations/20261231100000_notifications_push.sql`.
3. Gerar as chaves no seu computador (`npx web-push generate-vapid-keys`) e criar no EasyPanel `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` de contato). Não versionar. Trocar as chaves invalida as inscrições.
4. Publicar. 5. O job deve rodar em intervalo curto (idealmente 15 a 60 min). 6. Ativar em cada aparelho em `/notificacoes`.

## Roteiro de teste em aparelho real (obrigatório)
iPhone (iOS 16.4+): Safari → Compartilhar → Adicionar à Tela de Início → abrir pelo ícone → Notificações → Ativar → Enviar teste → fechar o app → tocar no aviso.
Android: Chrome → Instalar app → mesmos passos. Conferir também: sair e confirmar que o aparelho não recebe mais; modo avião mostra "Sem conexão".

## Voltas de versão
- O código `31b992d` funciona sobre o banco migrado.
- Voltar o código: o service worker instalado continua só com a tela de sem conexão; sem o novo job, nada é enviado.
- Rollback: `rollback/20261231100000_notifications_push.rollback.sql`.

## Não incluído
Categoria "Finanças" (não há aviso financeiro definido); configuração por organização de quais alertas existem (cada pessoa escolhe); antecedência menor que a do job.
