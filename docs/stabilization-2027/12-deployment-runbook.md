# Roteiro único de implantação (ordem técnica)
Pré-requisito já confirmado: as migrations do repositório existem no banco (SQL 10 sem pendências). **Nenhuma migration nova é necessária para este conjunto de commits.**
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
