# B1 — Qarvon Forms dentro do Qarvon OS (local; não publicado)

Origem: `~/Downloads/form` (repositório `jhanryw/form`, preservado; nada foi alterado nele).

## Estrutura
- Configurações e motor: `lib/public-forms/` (`forms/` idêntico ao original, `machine/`, `validation/`, `webhook/`, `tracking/`, `scheduling/`, `hooks/`, `storage.ts`, `ids.ts`, `rateLimit.ts`).
- Componentes: `components/public-forms/` (form, fields, tracking).
- Rotas: `/f/<slug>` (`sofa`, `porcelanato`, `geral`) com layout próprio (sem sidebar/sessão do OS) e `POST /api/forms/progress`.
- Isolamento: `proxy.ts` + `lib/public-forms/host-routing.ts`.
- Adaptador de teste: `lib/public-forms/sink.ts` (valida e descarta; nunca chama n8n, Sheets, Meta, CRM ou Cal.com). O B3/B4 troca só este arquivo.

## Compatibilidade
Next 16.4.6 (Forms 16.3.0), React 19.2.8 (igual), Zod 4, Tailwind 4, TypeScript 5. Dependências novas: `libphonenumber-js`, `react-markdown`. Aliases `@/` equivalentes (imports reescritos por sed). Único ajuste de CSS: animação `fade-in-up` em `app/globals.css`.

## Variáveis de ambiente (nenhuma é obrigatória)
- `PUBLIC_FORMS_HOST` (padrão `form.qarvon.com`): host que serve só formulários.
- `NEXT_PUBLIC_META_PIXEL_ID`: sem valor, o Pixel não carrega (o Forms original tinha ID padrão embutido; removido).
- `NEXT_PUBLIC_CALCOM_URL`: sem valor usa o padrão do Forms original (preservado).
- Não migradas: `N8N_FORM_WEBHOOK_*` (n8n sai da gravação) e as de `/purchase`/Meta CAPI.

## Fora do B1
Página interna `/purchase` e Meta CAPI (`/api/purchase`), dependem de Basic Auth próprio e não fazem parte da aquisição; seguem no projeto antigo. Persistência no Supabase, integração com CRM, Form Builder, DNS e EasyPanel: incrementos seguintes.

## Domínio público (futuro)
No host `PUBLIC_FORMS_HOST`: `/<slug>` é reescrito para `/f/<slug>` apenas se o slug existir; `/f/*`, `/api/forms/progress` e imagens estáticas passam; tudo o mais responde 404 (inclusive /login, /clientes, /api/jobs, /agendar), sem sessão nem cookie do OS. No host administrativo o comportamento anterior é mantido; `/f/*` e a API de formulários não exigem login.
