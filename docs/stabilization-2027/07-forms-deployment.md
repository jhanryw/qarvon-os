# Forms — domínio público e validação (form.qarvon.com)

Arquitetura: **mesma aplicação**, roteamento por hostname (`proxy.ts` + `lib/public-forms/host-routing.ts`). Não criar serviço novo.
No host público só respondem: `/<slug>` (se publicado), `/f/<slug>`, `/api/forms/*`, imagens. O resto é 404 (sem login/cookie do OS).

## Configuração (você)
1. **DNS** (Cloudflare ou provedor): registro `form` → mesmo destino do domínio do OS (A para o IP da VPS ou CNAME para o host do OS). Se Cloudflare: comece com proxy desligado (nuvem cinza) até o SSL emitir.
2. **EasyPanel** → serviço do Qarvon OS → Domains → *Add domain* `form.qarvon.com`, porta 3000 (a mesma do domínio do OS), HTTPS/Let's Encrypt ligado.
3. **Variáveis** (serviço do OS): `PUBLIC_FORMS_HOST=form.qarvon.com`, `APP_BASE_URL=https://<domínio do OS>`. Salvar → Deploy.
4. **Meta Pixel**: a variável global `NEXT_PUBLIC_META_PIXEL_ID` NÃO é mais usada. Cada formulário tem o campo "Pixel ID" no editor (seção Rastreamento). Qarvon: pixel da Qarvon; cliente: pixel do cliente; vazio = nenhum. Republique cada formulário após preencher.

## Validação após o deploy
- `curl -I https://form.qarvon.com/<slug-publicado>` → 200. `curl -I https://form.qarvon.com/login` → 404. `curl -I https://form.qarvon.com/` → 404.
- Abra em aba anônima e no celular; envie uma resposta com `?utm_source=teste&utm_campaign=teste`; ela deve aparecer em Forms → Respostas com origem. Use apenas dados de teste que você apague depois, preferencialmente em formulário em RASCUNHO/duplicado, nunca com pixel real configurado.
- Se 404 no slug publicado: aguarde até 30 s (cache) e confirme que o status é PUBLISHED.
- "Bootstrap MD" = `supabase/BOOTSTRAP.md` (token de `integration_credentials` só para a LP externa). Não é necessário para o Forms nativo.
