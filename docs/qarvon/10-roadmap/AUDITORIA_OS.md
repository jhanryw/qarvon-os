# Auditoria do Qarvon OS — 27/12/2026
**Base:** Next.js 16 (App Router), React 19, Supabase self-hosted (RLS, FKs compostas), Vitest, @react-pdf. Verificação por leitura de código e testes locais; produção não acessada.
**Antes das mudanças:** typecheck e lint limpos; 1041 testes passando, 41 pulados.

| Necessidade | Já existia | Lacuna | Feito agora |
|---|---|---|---|
| Lead e pipeline | CRM, pipeline, motivos de perda, atividades | etapas/motivos do lançamento não cadastrados | link para a mesa comercial |
| Mercado novo (E02) | `lead.segment` texto livre; formulário `geral`; taxonomia `growth_niches` | ensaio no app | score/proposta sem lista fixa |
| Simulador | motor `growth` com snapshot e PDF | vendas limitadas pela capacidade | campos `served*` (growth-1.3.0) |
| Diagnóstico e score | não havia | tudo | `lib/commercial` + tela |
| Preço/margem | propostas simples | margem, piso, exceção | `pricing.ts` + Deal Builder |
| Proposta | painel de propostas; PDF do growth | modelo sem custos/margem | PDF por lista de campos permitidos |
| Agenda | agendamento nativo `/agendar/[token]` | lembrete/no-show automático não localizado | mensagens manuais |
| Aquisição | formulários `/f`, CAPI, sync Meta, UTMs | validar em produção | LPs estáticas |
| Contratos | contratos, modelos, aditivos; assinatura externa registrada por referência | sem provedor de assinatura | minuta |
| Cobrança | financeiro interno | nenhum gateway integrado | pesquisa + contingência |
| Entrega | cockpit, produção, tarefas | sem Health Score (excluído de propósito antes) | rubrica manual |
| Marca | `public/brand/qarvon-logo.png`, tokens grafite/verde | nova direção | propostas; **nada alterado no app** |

**Ponto de atenção anterior a esta entrega:** `docs/PROGRESS.md` registra, em 21/12, quatro migrations (`20270116100000` a `…100300`) não aplicadas em produção. Confirme o estado antes de publicar.
