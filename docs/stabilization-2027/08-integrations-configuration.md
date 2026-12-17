# Integrações — diagnóstico e configuração

## Meta Marketing API — "Tempo limite excedido"
Código (verificado): cada requisição tem timeout de 30 s; antes, um timeout NÃO era repetido nem registrava onde travou. Agora: 1 nova tentativa e log `[meta-marketing] timeout|network após Xms path=... cause=...` (sem token). Causa raiz **não comprovada** sem logs de produção.
Diagnóstico no terminal do serviço no EasyPanel (nenhum comando usa token):
```bash
nslookup graph.facebook.com
node -e "const t=Date.now();fetch('https://graph.facebook.com/',{signal:AbortSignal.timeout(15000)}).then(r=>console.log('HTTP',r.status,Date.now()-t,'ms')).catch(e=>console.log('ERRO',e.cause?.code||e.name,Date.now()-t,'ms'))"
```
- `ENOTFOUND` → DNS do container. `ETIMEDOUT`/`UND_ERR_CONNECT_TIMEOUT` → saída de rede da VPS/firewall. `HTTP 400` rápido → rede OK; o problema é consulta pesada/token (veja o log após o deploy: `cause=n/a` com `timeout` = resposta lenta da Meta).
Depois do deploy, dispare a sincronização e envie as linhas `[meta-marketing]` dos logs do EasyPanel.

## Google Calendar
Integração é **somente OS → Google**, pela conexão de cada **responsável** (`owner_profile_id`). Não há Google → OS. Não envia se: compromisso sem responsável, responsável sem conexão ou conexão revogada. Agora o OS avisa na criação quando o evento não foi enviado. Edição envia só horário (título/descrição não são atualizados no Google — limitação conhecida). Configuração do Google Cloud: `docs/GOOGLE_SETUP.md`. Validação: o responsável conecta o Google em Configurações → Agenda, cria um compromisso **sem convidados** e confere o calendário.

## Push
Concluído e validado em produção (VAPID).
