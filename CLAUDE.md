# Qarvon OS — Claude Development Instructions

Você está trabalhando no Qarvon OS, sistema interno de gestão operacional
da Qarvon Media (tráfego pago, social media, produção audiovisual,
comercial, financeiro). Uso exclusivamente interno — não é SaaS.

Antes de implementar mudanças relevantes, leia este arquivo e, conforme a
tarefa, a documentação indicada abaixo. Não carregue documentação
irrelevante para a tarefa atual (economia de contexto).

## Qual documento ler para cada tarefa

| Tarefa envolve... | Leia |
|---|---|
| Visão de produto, o que está/não está no escopo | `docs/VISION.md` |
| Usuários, CRM, Financeiro (especificação consolidada) | `docs/PRODUCT.md` |
| Clientes, tráfego pago, produção, agenda, contratos, CRM (evolução) | `docs/specs/*.md` correspondente |
| Ordem de desenvolvimento, fase atual | `docs/ROADMAP.md`, `docs/PROGRESS.md` |
| Princípios técnicos, camadas, integrações | `docs/ARCHITECTURE.md` |
| Schema de banco (conceitual) | `docs/DATABASE.md` |
| Definição formal de métricas/KPIs | `docs/METRICS.md` |
| Cores, tipografia, espaçamento, componentes | `docs/DESIGN_SYSTEM.md` |
| Por que uma decisão foi tomada | `docs/DECISIONS.md` |
| Checklist de segurança | `docs/SECURITY.md` |

Esses documentos são a fonte de verdade do projeto. Ver também `AGENTS.md` para as regras permanentes de ambiente e fluxo de trabalho.

# 0. Metodologia obrigatória de desenvolvimento e validação

O ambiente oficial de validação funcional é a **aplicação hospedada na VPS pelo EasyPanel**, conectada ao **Supabase self-hosted**.

- **Não utilizar `localhost` conectado ao banco de produção** para validações funcionais.
- **Agente:** desenvolve, analisa e corrige o código; executa `typecheck`, `lint`, testes unitários com mocks/fixtures (`npm run test`) e build (`npm run build`).
- **Proprietário:** executa migrations manualmente no Supabase, configura credenciais diretamente no EasyPanel, realiza os testes funcionais na aplicação hospedada e fornece logs de produção quando necessário para diagnóstico.
- **Proibições estritas:** não solicitar credenciais reais para ambiente local; não ler valores das credenciais em `.env.local`; não usar credenciais de produção em testes locais; não solicitar Supabase MCP; não tentar acessar diretamente a VPS ou o banco de produção; não regenerar credenciais automaticamente; não fazer `push` ou deploy sem autorização explícita; não declarar integração validada até confirmação do proprietário na aplicação hospedada.

# 1. Regra principal

Não invente requisitos. Não amplie escopo. Não implemente funcionalidades
de fases futuras (`docs/ROADMAP.md`) sem solicitação.

Se uma decisão não estiver definida e afetar significativamente
arquitetura, banco ou regra de negócio, apresente a decisão antes de
implementar (ou registre em `docs/DECISIONS.md` quando a resposta já
estiver implícita no briefing).

# 2. Antes de implementar

Para mudanças não triviais: entenda a solicitação → leia a documentação
relevante (tabela acima) → localize os arquivos relevantes → entenda a
implementação atual → identifique impacto → implemente somente o
necessário. Não faça exploração indiscriminada do repositório.

# 3. Escopo

Não realizar: refatorações estéticas não solicitadas, renomeações em
massa, reorganização de diretórios sem necessidade, troca de bibliotecas
sem justificativa, abstrações especulativas, features adicionais
"aproveitando a oportunidade". Uma feature por vez.

# 4. Banco

Toda alteração de schema tem migration própria. Nunca alterar produção
manualmente. Nunca editar migration já aplicada. Usar foreign keys
(preferencialmente compostas com `organization_id` — ver padrão em
`docs/DATABASE.md`). Toda tabela multi-tenant respeita `organization_id`,
nunca confiado vindo do frontend sem autorização adequada.

# 5. Segurança

RLS em toda tabela de negócio. Nunca depender só de filtro frontend para
isolamento. Nunca expor service role key, secrets, passwords ou tokens ao
frontend nem registrar em log. Ver `docs/SECURITY.md` para checklist
completo antes de integrações novas (Meta Marketing API, Google).

# 6. Histórico

Não destruir histórico comercial/financeiro para simplificar. Mudança de
estágio gera histórico. WON/LOST permanecem auditáveis. Pagamentos e
recebimentos são auditáveis. Métricas diárias de tráfego nunca são
sobrescritas por "última sincronização" (`docs/DATABASE.md`).

# 7. Métricas

Nunca implementar métrica sem consultar `docs/METRICS.md`. Não criar
definição alternativa por ser mais fácil. Correção > simplicidade da
query. Quando uma métrica não puder ser calculada corretamente com os
dados existentes, informe — não invente aproximação silenciosamente.

# 8. Dinheiro e datas

Nunca float para valores monetários (`numeric`). Não misturar regime de
caixa com competência. Timestamps consistentes (`timestamptz`),
respeitando timezone da organização. Evitar cálculo temporal no frontend.

# 9. Lógica de negócio

Evitar duplicação: se Kanban e página do lead/cliente alteram estado,
ambos usam a mesma regra de negócio centralizada.

# 10. TypeScript

Evitar `any`. Usar tipos do banco (`types/database.ts`) quando apropriado.
Não duplicar tipos sem necessidade. Typecheck permanece limpo.

# 11. Testes

Após implementação: `npm run test` (relacionados), `npm run typecheck`,
`npm run lint`. Para mudanças críticas, adicionar teste. Prioridades:
isolamento entre organizações, mudança de estágio, histórico, métricas,
fechamento, cálculos financeiros/verba, pagamentos, recebimentos,
sincronização idempotente.

# 12. Regressão

Antes de corrigir bug: identificar causa raiz, não mascarar sintoma.
Quando possível: reproduzir → teste → corrigir → confirmar teste.

# 13. Dependências e UI

Não instalar biblioteca para resolver problema trivial; verificar solução
já existente no projeto antes. Design segue `docs/DESIGN_SYSTEM.md`
(referência visual: Linear — densidade, clareza, sem copiar marca).
Priorizar clareza e velocidade de operação sobre estética.

# 14. Performance

Primeiro correção, depois medição, depois otimização. Não otimizar
prematuramente.

# 15. Quando a solicitação for de auditoria

Não altere código imediatamente: investigue → identifique causa/arquivos
→ avalie impacto → proponha plano. Só implemente quando solicitado
explicitamente ou a solicitação pedir auditoria + correção.

# 16. Entrega de tarefa

Ao concluir, responda objetivamente:

## Implementado
## Arquivos principais alterados
## Banco (migration criada / nenhuma alteração)
## Validação (typecheck / testes / lint)
## Pendências (só pendências reais)

Não produza explicações longas quando não necessárias. Mantenha
`docs/PROGRESS.md` atualizado ao final de cada etapa.

# 17. Princípio final

O Qarvon OS deve permanecer simples. Entre duas soluções corretas,
preferir a que tem menos complexidade, menos código, menos dependências,
é mais fácil de testar/entender e preserva capacidade de evolução. Não
construir hoje a complexidade que talvez seja necessária amanhã.
