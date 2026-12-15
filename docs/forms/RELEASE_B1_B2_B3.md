# Release B1 + B2 + B3 — Forms integrado ao Qarvon OS

Commit: `feat(forms): integrate public forms, native CRM ingestion and form builder`. Publicação inicial **somente no Qarvon OS**: sem DNS, sem desativar o Forms independente, sem importação automática em produção.

## Pré-requisitos (nesta ordem)
1. **Backup** do Supabase.
2. Aplicar as migrations, em ordem: `20261222100000_public_forms.sql`, `20261223100000_form_manager.sql`. Ambas são aditivas (tabelas, funções, view, índice e policies novas); nenhuma altera tabelas existentes. Rollbacks: `supabase/maintenance/rollback_20261223100000.sql` e depois `rollback_20261222100000.sql` (apagam sessões/eventos de formulários; leads criados permanecem).
3. Deploy do OS **depois** das migrations (o código novo exige as tabelas).
4. `SUPABASE_SERVICE_ROLE_KEY` **real** no EasyPanel: a rota pública e a resolução de slug usam o client administrativo. O PROGRESS registra uma pendência anterior de chave de demonstração (401); com ela, `/f/*` responde 404/503. Confirme antes de testar.

## Compatibilidade
- Código atual (release A1–A3) com as novas migrations: seguro (apenas objetos novos; a única escrita em tabela existente é uma nova linha em `lead_sources` ao criar o primeiro lead por formulário).
- Código novo com banco sem as migrations: `/forms` e `/f/*` falham; o gancho no detalhe do lead esconde o painel; demais módulos não dependem delas.

## Variáveis de ambiente (todas opcionais)
| Variável | Uso |
|---|---|
| `PUBLIC_FORMS_HOST` | Host público dos formulários (padrão `form.qarvon.com`). Runtime. Nesse host só `/f/<slug>`, `/<slug>` publicado, `/api/forms/progress` e imagens respondem; todo o resto é 404. |
| `PUBLIC_FORMS_REDIRECT_HOSTS` | Hosts extras (vírgula) autorizados para redirecionamento externo de agendamento, além de `cal.com`, `app.cal.com` e o Cal.com atual. Runtime. |
| `NEXT_PUBLIC_META_PIXEL_ID` | Pixel só carrega se definido (build-time). Sem valor padrão embutido. |
| `NEXT_PUBLIC_CALCOM_URL` | Destino legado para formulários sem `scheduling` (build-time). Padrão no código: o Cal.com atual da Qarvon. |

## Falhas antigas conhecidas (fora desta release)
Duas asserções da suíte de banco já falhavam antes e continuam: `pipeline_isolation.sql` e `pipeline_rpc.sql` esperam que `DELETE` em `lead_stage_history` seja bloqueado, mas a migration `20261209140000` criou deliberadamente essa policy. Testes e policies **não foram modificados**; decisão pendente do proprietário.

## Validação feita
typecheck, lint, 807 testes, build e suíte de banco (22 arquivos) em Postgres descartável, incluindo `public_forms.sql` (27) e `form_manager.sql` (22) e os dois rollbacks. **Não validado na aplicação hospedada.** Não concluídos: matriz visual dos 3 formulários (mobile/desktop, qualificado/desqualificado) e navegação das telas administrativas (exigem login).

## Smoke tests (hospedado; sem Cal.com real, Pixel ou destinos externos)
Pré: não defina `NEXT_PUBLIC_META_PIXEL_ID`; use dados fictícios; **não clique** no botão final de agendamento dos formulários publicados (redireciona ao Cal.com).
1. **Importação**: ADMIN em `/forms` → "Importar formulários do código" → `sofa`, `porcelanato`, `geral` = IMPORTED; repetir = UNCHANGED.
2. **Permissões**: SALES vê só `Forms › Respostas`; `/forms` redireciona; PRODUCTION não vê o item.
3. **Criar/editar**: criar `teste-interno`; alterar título, adicionar pergunta de escolha com alternativa desqualificante; salvar; "Revisar critérios".
4. **Preview isolado**: no editor, conferir Mobile/Desktop; percorrer qualificado e desqualificado; o botão final mostra "Simulação…". Rede do navegador sem chamadas a `/api/forms/progress`. Abrir `/forms-preview/<id>` deslogado → login; no host público → 404.
5. **Publicação**: publicar → versão v1/v2; abrir `/f/teste-interno` sem login (200) sem deploy; editar rascunho e confirmar que a página pública não muda até publicar.
6. **Versionamento**: publicar nova versão; "Restaurar no rascunho" da anterior e publicar (vira nova versão). Uma sessão aberta antes da publicação continua na versão antiga.
7. **Despublicar/arquivar**: despublicar → `/f/teste-interno` 404; "Publicar versão atual" volta; arquivar bloqueia edição; restaurar.
8. **Host público** (só com o host apontado ao OS; sem mexer em DNS, use `curl -H "Host: form.qarvon.com"`): `/f/<slug>` 200; `/clientes`, `/login`, `/api/jobs/x` 404.
9. **Sessão e CRM**: preencher `teste-interno` (publicado, sem agendamento) com WhatsApp fictício: anônimo/incompleto aparece em Respostas sem lead; qualificado cria 1 lead (fonte "Formulário Qarvon") e o detalhe do lead mostra "Formulário de origem"; repetir o mesmo telefone reaproveita o lead sem mudar a etapa.
10. **Encaminhamento manual**: em Respostas, contato identificado desqualificado → "Encaminhar ao CRM" cria lead; segundo clique informa que já está vinculado; sessão anônima não oferece o botão.
11. **Falha**: indisponibilidade do Supabase deve resultar em 503 no `POST /api/forms/progress` (nunca sucesso), com reenvio automático depois.
12. Limpeza: arquivar `teste-interno`; leads de teste removidos pelo fluxo normal do CRM.
