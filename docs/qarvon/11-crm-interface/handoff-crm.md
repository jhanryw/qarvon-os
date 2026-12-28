# Handoff — CRM externo (P1, projeto e repositório separados)
Nada foi auditado nem alterado no CRM. **Não vender até homologar.**
## Antes de tudo
Confirmar repositório, versão, licença (não presumir MIT), dependências, permissão de white-label, recursos da VPS, backup restaurável.
## Requisitos
Organizações/tenants com isolamento no banco, API, storage e realtime · admin completo, cliente limitado · RBAC no servidor + feature flags por tenant (flag não é permissão) · sem service role no navegador · WhatsApp oficial (não oficiais só em teste, com risco documentado) · inbox, contatos, origem quando existir, status (novo, qualificado, agendado, compareceu, proposta, ganho, perdido), valor/data da venda, auditoria · dashboard por empresa com N/D · sem dados sensíveis para plataformas; sem IA treinada em conversas · retenção, exportação, exclusão, TLS, rate limit.
## Contrato OS ↔ CRM
`organization_id` mapeado · API/webhook autenticado e idempotente · payload mínimo (métricas agregadas) · retentativa e conciliação · bancos e credenciais separados.
## Homologação
2 tenants sintéticos, tentativa de acesso cruzado em leitura/escrita/exportação/webhook, flags, venda simulada, origem conhecida e desconhecida, restauração de backup, carga da VPS, licença.
## Alternativa se não homologar
Funil do OS (equipe interna) + planilha de vendas autorizada preenchida pelo cliente.
