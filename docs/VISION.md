# Qarvon OS — Vision

## 1. O que é o Qarvon OS

Qarvon OS é o sistema interno de gestão operacional da Qarvon Media,
agência de marketing especializada em gestão de tráfego pago, social
media e produção audiovisual.

O objetivo é centralizar a operação da agência — clientes, tráfego pago,
produção de conteúdo, comercial e financeiro — em uma interface simples,
rápida e orientada à tomada de decisão.

O sistema não deve tentar substituir todas as ferramentas utilizadas pela
empresa (ex.: Meta Ads Manager continua sendo onde campanhas são
efetivamente editadas; Google Drive continua sendo onde mídia é
armazenada).

Uso: **exclusivamente interno**, pela equipe da agência. Não é um produto
SaaS, não tem portal de cliente, não é vendido ou cobrado por uso.

---

# 2. Domínios do produto

Substituindo o escopo anterior (CRM + Financeiro apenas — ver
`docs/DECISIONS.md`), o Qarvon OS 2.0 organiza-se em torno do **cliente**
como entidade central, com os seguintes módulos (ver `docs/ROADMAP.md`
para ordem e `docs/specs/` para requisitos de cada um):

1. Clientes (cadastro, serviços contratados, estrutura individual)
2. Tráfego pago (Meta Marketing API, verba, dashboards, relatórios)
3. Produção (Kanban operacional, calendário editorial, roteiros)
4. CRM comercial (preservado do ciclo anterior, evoluído)
5. Agenda (interna e pública)
6. Contratos
7. Financeiro (receitas, despesas, fluxo de caixa, DRE)

Gestão operacional de clientes **deixa de estar fora de escopo** — é
agora o núcleo do produto. Isso é uma mudança de direção deliberada, não
um erro da versão anterior: o ciclo anterior priorizou validar CRM e
Financeiro primeiro; este ciclo expande para a operação completa.

---

# 3. Problema

A agência precisa conseguir responder rapidamente perguntas como:

**Comercial**: quantos leads entraram? De onde vieram? Qual a conversão?
Quanto está no pipeline?

**Clientes/Tráfego**: quais contas de anúncio estão ativas? Qual o
investimento realizado vs. verba planejada? Quais clientes têm verba perto
de esgotar? Qual o ROAS, CPL, CPA por cliente?

**Produção**: o que está em produção agora? O que falta publicar essa
semana? Quais recorrências (relatório semanal, planejamento editorial)
estão pendentes?

**Financeiro**: quanto entrou, quanto saiu, quanto falta receber/pagar,
qual a margem por cliente?

Hoje essas respostas dependem de múltiplas ferramentas (Adveronix, n8n,
planilhas, WhatsApp, memória). O Qarvon OS deve transformar isso em
informação operacional única.

---

# 4. Princípio central

O sistema deve exigir pouco esforço para ser alimentado e entregar muita
informação em troca.

REGRA:

> O usuário não deve precisar preencher 20 campos para cadastrar um lead
> ou um cliente.

Informações podem ser enriquecidas ao longo do relacionamento.

---

# 5. Filosofia de produto

O Qarvon OS deve ser:

- simples
- rápido
- visual
- confiável
- orientado a dados
- fácil de manter
- fácil de evoluir

O sistema NÃO deve ser:

- um clone do ClickUp, HubSpot, Pipedrive ou Cal.com
- um sistema contábil ou fiscal
- um sistema de RH / folha de pagamento
- uma ferramenta de chat / atendimento omnichannel
- uma plataforma de hospedagem de mídia (vídeos/fotos ficam no Google
  Drive, nunca no Supabase)
- um produto SaaS multi-agência

---

# 6. Experiência desejada

Exemplo — ciclo de um cliente de tráfego pago:

Cliente cadastrado
→ serviço "Gestão de tráfego pago" contratado
→ conta de anúncio vinculada
→ sincronização horária de métricas
→ dashboard mostra investimento x verba planejada
→ alerta se ritmo de consumo estiver fora do esperado
→ toda segunda-feira, relatório da semana anterior é gerado para copiar e
  enviar pelo WhatsApp
→ otimizações relevantes são registradas com motivo e resultado esperado

Exemplo — ciclo comercial (preservado do ciclo anterior):

Novo lead
→ cadastro rápido
→ aparece no pipeline
→ responsável trabalha o lead
→ estágio muda, histórico é gerado
→ lead fecha (WON)
→ convertido em cliente, sem duplicar cadastro

O sistema deve evitar duplicidade de entrada de dados entre módulos.

---

# 7. Dashboards

Dashboards devem responder perguntas, apoiadas em métricas com definição
formal (`docs/METRICS.md` para comercial/financeiro; as métricas de
tráfego pago, quando implementadas, seguem o mesmo princípio — ver
`docs/specs/03-meta-marketing.md`). Não devem existir apenas por
estética. Cada gráfico ou KPI deve apoiar alguma decisão.

---

# 8. Dados históricos

O sistema deve preservar histórico. Nunca depender apenas do estado
atual — válido para estágio de lead (já implementado), métricas diárias de
tráfego (nunca sobrescritas por "última sincronização"), e otimizações
aplicadas em campanhas.

---

# 9. Arquitetura futura

O sistema deve permitir evolução futura para: Google Ads, métricas
orgânicas do Instagram, inteligência artificial, melhorias mobile, outras
automações. Nenhuma dessas deve ser construída agora — ver seção "Fora do
roadmap" em `docs/ROADMAP.md`.

---

# 10. Regra de escopo

Antes de desenvolver qualquer funcionalidade, perguntar:

1. A qual módulo isso pertence (`docs/ROADMAP.md`)?
2. É necessário na fase atual?
3. Existe uma forma mais simples?
4. Estamos criando algo porque precisamos ou porque seria interessante?

Se não for necessário para a fase atual, deve ficar fora do escopo.
