# C3 — Growth Calculator pública (calculadora.qarvon.com)

Mesma aplicação, repositório, Supabase e infra. Reaproveita o motor (`growth-1.1.0`), benchmarks, PDF, intake do CRM, agenda nativa, atribuição e preferências de contato.

## Arquitetura
- **Três superfícies isoladas por host** (`lib/public-forms/host-routing.ts`, aplicado em `proxy.ts`): administrativo, formulários (`PUBLIC_FORMS_HOST`) e calculadora (`PUBLIC_CALCULATOR_HOST`, padrão `calculadora.qarvon.com`).
  - Calculadora serve apenas: `/` (→ `/c`), `/c`, `POST /api/calc/{session,simulate,event,contact,schedule}`, `GET /api/calc/report/<token 43 chars>` e arquivos estáticos. Todo o resto = 404 (CRM, financeiro, configurações, login, `/f`, `/agendar`, jobs, integrações).
  - `/c` e `/api/calc/*` são 404 nos hosts administrativo e de formulários.
- **Organização derivada do servidor**: a RPC `_calc_org()` usa a única `growth_public_config` com `enabled = true` (índice único parcial; 0 ou >1 ⇒ indisponível). O visitante nunca envia organização, resultados ou lead.
- **Cálculo no servidor**: `/api/calc/simulate` valida premissas (zod estrito), monta cenários (Base ± variação explícita configurável, exibida ao visitante), roda `computeScenarios` e persiste só o resultado do servidor.
- **Referências públicas**: `growth_benchmarks.public_approved` (somente ADMIN; check no banco bloqueia fictícia, B2B Qarvon, arquivada ou moeda ≠ BRL; arquivar remove a aprovação). A calculadora recebe apenas campos agregados, sem `import_ref`. Sem referência aprovada, o campo fica vazio e o visitante informa a premissa; a fonte só entra no relatório se o visitante manteve o valor.
- **Sessão/relatório**: tokens de 256 bits; só o SHA-256 é guardado. Relatório: 7 dias, 404 idêntico para inválido/expirado/inexistente, `no-store`, `noindex`, rate limit por IP, PDF com texto "Próximos passos" configurável (sem recomendações internas).
- **CRM**: visitante anônimo não gera lead. Contato (opcional, com aviso versionado) registra a sessão; encaminhamento por critério configurável (`NEVER`/`ON_CONTACT`/`ON_THRESHOLD`). Reaproveita lead ABERTO com o mesmo WhatsApp (nunca move etapa), senão cria na origem "Calculadora Qarvon". Preferência promocional gravada na sessão (desmarcada por padrão, só se habilitada).
- **Agenda**: `/api/calc/schedule` usa `issuePublicBookingLinkSystem` (agenda nativa); só para lead da própria sessão. Clique ≠ reunião: reuniões confirmadas vêm de `appointments`.
- **Analytics**: `calc_analytics(from,to)` (sessões, simulações, etapas, contatos, relatórios, cliques, leads, reuniões confirmadas, contratos ganhos, por `utm_source`), origem separada dos formulários; sem métricas financeiras duplicadas.
- **Admin**: `/growth/publica` (ADMIN): ativar/desativar sem deploy, nichos, textos, critério de encaminhamento, captura, agendamento, aviso/versão, variação dos cenários, aprovação de referências, analytics. Painel "Calculadora pública" no lead (CRM).
- Pixel/CAPI **não existem** nesta superfície.

## Banco
`supabase/migrations/20261227100000_growth_public_calculator.sql` (aditiva; ordem: 20261225 → 20261226 → 20261227). Rollback: `supabase/maintenance/rollback_20261227100000.sql` (APAGA sessões/contatos/relatórios/configuração da calculadora; leads criados permanecem — exporte antes). Teste: `supabase/tests/database/growth_public.sql` (22).

## Implantação (NÃO executada)
1. Backup; aplicar as 3 migrations na ordem.
2. EasyPanel: variável `PUBLIC_CALCULATOR_HOST=calculadora.qarvon.com`; demais já existentes (`SUPABASE_SERVICE_ROLE_KEY`, `APP_BASE_URL`, `PUBLIC_FORMS_HOST`).
3. Adicionar domínio `calculadora.qarvon.com` ao mesmo serviço e registro DNS (CNAME/A como os outros hosts) — **somente com autorização**.
4. Em `/growth/publica`: cadastrar nichos, aprovar referências (ou deixar vazio), aviso de privacidade, e só então ativar.

## Smoke tests (aplicação hospedada, proprietário)
1. `calculadora.qarvon.com/` abre a calculadora; `/crm`, `/login`, `/growth`, `/f/x` retornam 404 nesse host; `/c` retorna 404 no host do OS.
2. Desativada em `/growth/publica` ⇒ 404 sem deploy.
3. Simulação nos dois modos (meta e investimento) no celular e no desktop; conferir contra o motor interno.
4. Sem referências aprovadas: campos vazios e "indisponível" onde faltar dado.
5. Capturar contato: lead criado/vinculado conforme critério; repetir o mesmo WhatsApp não duplica nem muda etapa.
6. Abrir o PDF pelo link; alterar 1 caractere do token ⇒ 404; token expirado ⇒ 404.
7. Agendar: abre `/agendar/<token>` do OS; só após criar o agendamento aparece em "Reuniões confirmadas".
8. `/growth/publica`: analytics e aprovação/remoção de referência refletem na calculadora.

## Limitações
- Rate limit em memória por instância (igual aos formulários); com réplicas, usar store compartilhado.
- Ver o PDF e a UI no navegador/celular real **não foi feito** nesta sessão; sem validação na aplicação hospedada.
- Visitas sem interação não são medidas (sem rastreador de página).
- Conversão por quantidade de contratos usa `deals.closed_at` posterior à sessão (mesmo critério de `forms_acquisition`); valor financeiro fica nos módulos financeiros.
- Link do relatório só é exibido na tela (sem e-mail/WhatsApp automático).
- O motor continua não modelando conversão ao longo do tempo (`CONVERSION_NOT_MODELED`).
