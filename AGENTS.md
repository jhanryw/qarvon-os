# Qarvon OS — Instruções Permanentes para Agentes

Este arquivo define a metodologia obrigatória de trabalho para qualquer agente que atue no repositório do Qarvon OS (em conjunto com [CLAUDE.md](./CLAUDE.md)).

## 1. Divisão de responsabilidades e ambiente oficial

O ambiente oficial de validação funcional é a **aplicação hospedada na VPS via EasyPanel**, conectada ao **Supabase self-hosted** exclusivo do projeto.

**Proibido:**
- Utilizar `localhost` conectado ao banco de produção para realizar validações funcionais.
- Solicitar credenciais reais para ambiente local.
- Ler os valores das credenciais existentes em `.env.local` (ou qualquer arquivo `.env*`).
- Utilizar credenciais de produção para executar testes locais.
- Solicitar ou tentar usar Supabase MCP.
- Tentar acessar diretamente a VPS ou o banco de produção.

**Responsabilidades:**
- **Agente:** desenvolve, analisa e corrige o código; executa `npm run typecheck`, `npm run lint`, `npm run test` (testes unitários com mocks/fixtures) e `npm run build` (ou `npx next build --webpack` quando documentado); cria migrations versionadas e consultas SQL diagnósticas somente de leitura quando necessário.
- **Proprietário:** executa migrations manualmente no Supabase self-hosted; configura credenciais e variáveis de ambiente diretamente no EasyPanel; realiza testes funcionais na aplicação hospedada; fornece logs sanitizados da aplicação publicada quando necessário para diagnóstico.

## 2. Segurança e sigilo

- Nunca exibir, registrar, copiar ou versionar tokens da Meta, `SUPABASE_SERVICE_ROLE_KEY`, chaves de criptografia (`META_TOKEN_ENCRYPTION_KEY`, `GOOGLE_TOKEN_ENCRYPTION_KEY`), `INTEGRATION_TOKEN_PEPPER`, `JWT_SECRET`, headers `Authorization` ou payloads sensíveis em logs, respostas, documentação ou Git.
- Nunca regenerar credenciais automaticamente.
- Em logs de servidor, registrar apenas estado booleano de presença de variáveis (ex.: `hasMetaTokenEncryptionKey: true/false`), etapa da operação, código de erro estrutural e identificador de correlação — nunca valores de segredos.

## 3. Banco de dados e migrations

- Nunca alterar banco de produção manualmente fora de migrations versionadas em `supabase/migrations/`.
- Nunca editar uma migration já aplicada em produção; correções estruturais exigem uma nova migration versionada em ordem cronológica (`YYYYMMDDHHMMSS`).
- Consultas diagnósticas fornecidas ao proprietário devem ser estritamente de leitura (`SELECT`) e nunca devem consultar ou retornar tokens armazenados, mesmo criptografados.

## 4. Regra de entrega

- Não executar `git push` ou deploy sem autorização explícita do proprietário.
- Não declarar nenhuma integração ou funcionalidade validada até que o proprietário confirme o funcionamento na aplicação hospedada na VPS.
- Consultar `CLAUDE.md` para todas as regras de escopo, arquitetura, métricas, segurança e entrega.
