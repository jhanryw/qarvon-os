# Roteiro único de implantação (ordem técnica)
Pré-requisito já confirmado: as migrations do repositório existem no banco (SQL 10 sem pendências). Migrations novas, nesta ordem (cada uma em execução própria no SQL Editor; todas têm pré-validação, pós-validação e rollback em `supabase/maintenance/`):
1. `20270102100000_service_catalog_pricing.sql` (JÁ APLICADA por você)
2. `20270103100000_external_kpi_snapshots.sql` — cockpit/Santtorini (sem ela o painel mostra aviso; nada quebra)
3. `20270104100000_production_task_recordings.sql` — gravações na Agenda (sem ela o agendamento de gravação falha com mensagem; a sobreposição segue como antes)
4. `20270105100000_meta_value_mode_first_payment.sql` — rode SOZINHA (ALTER TYPE ... ADD VALUE)
5. `20270106100000_client_service_changes.sql` — encerrar/alterar valor de serviço
Todas são aditivas: o código antigo continua funcionando sem elas, e o novo degrada com mensagem. Aplique 2–5 ANTES do push para ter tudo ativo no primeiro deploy.
Configurações novas (EasyPanel): Santtorini: `SANTTORINI_KPI_URL` (https), `SANTTORINI_KPI_TOKEN`, `SANTTORINI_ORGANIZATION_ID`, `SANTTORINI_JOBS_SECRET` + cron externo horário `POST /api/jobs/santtorini-kpis` com `Authorization: Bearer $SANTTORINI_JOBS_SECRET` (só depois de o ERP expor o endpoint do contrato). Meta Conversions: em Configurações → Integrações → Meta, escolher "Primeiro pagamento confirmado" no valor da conversão.
1. **Backup** do banco (antes de qualquer SQL destrutivo).
2. **Push** (somente com seu OK) → o EasyPanel faz o build. Confirme no log: build verde e container iniciado.
3. **Variáveis (EasyPanel, serviço do OS)**: `PUBLIC_FORMS_HOST=form.qarvon.com`, `APP_BASE_URL=https://<domínio do OS>`; remova a dependência de `NEXT_PUBLIC_META_PIXEL_ID` (não é mais lida). `ALLOW_TEST_DATA` NÃO deve existir em produção.
4. **Domínio de Forms**: DNS + EasyPanel conforme `07-forms-deployment.md`.
5. **Verificação**: `GET /api/health` (vivo) e `GET /api/health/ready` (config + banco; 503 = degradado).
6. **Páginas**: visão geral (erro agora indica `[fonte: ...]`), Notificações, Verba/Performance (erro mostra código), Clientes → ficha (3 abas), Tráfego pago (selecionar cliente), Calculadora (memória de cálculo), Configurações (menu agrupado), Financeiro (3 itens).
7. **Meta timeout**: comandos de `08-integrations-configuration.md` e envie os logs `[meta-marketing]`.
8. **Forms reais**: criar/duplicar, preencher Pixel ID **do dono**, publicar, testar em aba anônima e celular, enviar com UTMs, conferir em Respostas.
9. **Limpeza de QA** (só com backup): `06_qa_cleanup_preview.sql` (blocos A–D) → você aprova IDs → `07_qa_cleanup_approved.sql` em simulação → aplicar (`v_apply := true`) → conferir indicadores.
10. **Saldo inicial 2027** e lançamentos reais pelo Financeiro (após a limpeza).
Rollback de código: redeploy do commit anterior no EasyPanel (nenhuma migration envolvida).


---

# ROTEIRO ÚNICO DE IMPLANTAÇÃO (versão definitiva — substitui as listas anteriores)

Ordem; nada aqui exige push antes do passo 3. Todos os passos externos estão consolidados neste bloco.

**1. Banco (você, SQL Editor, uma migration por vez)** — SQL completo, pré/pós-validação e rollback em `13-migrations-final.md`:
`20270103100000` → `20270104100000` → `20270105100000` (sozinha) → `20270106100000` → `20270107100000` → `20270108100000` → `20270109100000`; depois `notify pgrst, 'reload schema';`.

**2. EasyPanel (variáveis)** — `APP_BASE_URL` (https do host administrativo) · `PUBLIC_FORMS_HOST=form.qarvon.com` · `META_TOKEN_ENCRYPTION_KEY` (já existente) · `FORMS_META_EVENTS_ENABLED=true` **somente** quando for homologar Lead/QualifiedLead/Schedule · Santtorini (quando o ERP expuser o endpoint): `SANTTORINI_KPI_URL`, `SANTTORINI_KPI_TOKEN`, `SANTTORINI_ORGANIZATION_ID`, `SANTTORINI_JOBS_SECRET` + cron horário `POST /api/jobs/santtorini-kpis` com `Authorization: Bearer $SANTTORINI_JOBS_SECRET`. **Não definir** `ALLOW_TEST_DATA` em produção.

**3. Push e deploy** — só com a sua autorização; o EasyPanel faz o build. Conferir `/api/health/ready`.

**4. DNS/SSL** — `form.qarvon.com` apontando para a mesma aplicação (EasyPanel → domínio + certificado).

**5. Configuração na interface** — Integrações → Meta: valor da conversão = "Primeiro pagamento confirmado". Forms → cada formulário: Pixel ID do dono; marcar (opcional) os eventos de servidor; republicar. Pixel do formulário precisa ser o da integração Meta da organização para o envio de servidor.

**6. Validação em produção (você)** — erros "Falha ao consultar…" (agora identificam a fonte), timeout da Meta (logs `[meta-marketing]`), agendamento de gravação (cria na Agenda e no calendário editorial), aditivo em contrato ativo, cockpit com histórico a partir do 2º dia, Lançamentos no celular.

**7. Limpeza de QA (você decide)** — `06_qa_cleanup_preview.sql` (somente leitura) → aprovar a lista → `07_qa_cleanup_approved.sql` (simulação por padrão). Testada neste ciclo em Postgres descartável com o schema completo (constraints e triggers reais): simulação não apaga; aplicação remove só o cliente indicado e suas dependências; o cliente real e seus recebíveis permanecem.

**8. Santtorini** — finalizada separadamente no projeto do ERP (contrato em `10-santtorini-integration.md`). Nada a fazer no ERP a partir deste repositório.


---

## ORDEM FINAL DE IMPLANTAÇÃO (atualização)

Compatibilidade com o código **atualmente em produção** (que não conhece as novas estruturas):
- `20270110` (agendamento nativo + rate limit): só cria tabelas/funções novas e um gatilho em `appointments` que só toca as tabelas novas → **segura antes do push**.
- `20270112` (aditivos no valor mensal): só adiciona colunas/funções e recria `register_contract_amendment`, usada apenas pelo código novo → **segura antes do push**.
- `20270111` (proteção do histórico): revoga DELETE direto em leads/histórico. O código antigo exclui lead por DELETE direto → **depois do deploy** (antes do deploy, "Excluir lead" falharia). Não afeta SQL Editor, `service_role` nem a limpeza de QA.

Ordem: (1) `20270110` → (2) `20270112` → (3) `14_validacao…` (esperado: falhas 0, exceto o item da 20270111 que ainda será verdadeiro apenas depois) → (4) push/deploy → (5) `20270111` → (6) `14_validacao…` de novo (falhas: 0) → (7) `notify pgrst, 'reload schema';` → (8) cron diário `POST /api/jobs/contract-amendments` (00:10 America/Sao_Paulo, `Authorization: Bearer $FINANCIAL_JOBS_SECRET`; sem o cron o cockpit sinaliza "Aditivos de contrato" desatualizado, e MRR/projeção/geração financeira aplicam aditivos vencidos por conta própria antes de calcular).
