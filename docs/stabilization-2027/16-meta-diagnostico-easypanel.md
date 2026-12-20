# Diagnóstico de rede da Meta Marketing API (terminal do container, somente leitura)

O token **nunca** é impresso: é lido de variável de ambiente já exportada na sessão (`read -s`) e enviado por header.

```bash
# 1) DNS (IPv4 e IPv6) e rota de saída
getent ahosts graph.facebook.com | head
# 2) Tempos separados de conexão / TLS / 1º byte / total (endpoint público, sem token)
curl -s -o /dev/null -w 'dns=%{time_namelookup} conn=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total} http=%{http_code}\n' https://graph.facebook.com/v24.0/
# 3) Forçar IPv4 (se 2 demorar/falhar e isto passar, o problema é IPv6)
curl -4 -s -o /dev/null -w 'ipv4 conn=%{time_connect} total=%{time_total} http=%{http_code}\n' https://graph.facebook.com/v24.0/
# 4) Autenticação sem expor o token (digite o token quando solicitado; não aparece na tela nem no histórico)
read -rs META_TOKEN; echo
curl -s -H "Authorization: Bearer $META_TOKEN" 'https://graph.facebook.com/v24.0/me/adaccounts?fields=account_id,account_status&limit=5' -w '\nhttp=%{http_code} total=%{time_total}\n'
# 5) Insights representativo (1 dia, nível campanha). Troque ACT_ID.
curl -s -H "Authorization: Bearer $META_TOKEN" -G 'https://graph.facebook.com/v24.0/act_ACT_ID/insights' \
  --data-urlencode 'level=campaign' --data-urlencode 'fields=spend,impressions' --data-urlencode 'limit=5' \
  --data-urlencode 'time_range={"since":"2026-12-18","until":"2026-12-18"}' -w '\nhttp=%{http_code} total=%{time_total}\n'
unset META_TOKEN
```

Interpretação: (1) falha → DNS; (2) `conn` alto → saída bloqueada/lenta; `tls` alto → proxy/TLS; `ttfb` alto → Meta lenta;
(3) ok e (2) não → IPv6; (4) `code 190` → token expirado, `code 200/10` → permissão; (5) lento só aqui → consulta pesada
(o código agora divide intervalos automaticamente).

Logs da aplicação: procurar `[meta-marketing] timeout|network` (com `cause=`: ENOTFOUND=DNS, ETIMEDOUT/UND_ERR_CONNECT_TIMEOUT=saída)
e `dividindo` (intervalo grande foi dividido).
