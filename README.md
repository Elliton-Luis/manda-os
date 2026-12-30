# mandaOS

Aplicação web multi-tenant para emissão, gestão e compartilhamento de Ordens de Serviço (OS) com foco em baixa latência, baixo custo operacional e experiência mobile-first.

## Arquitetura & Stack

- **Frontend / Fullstack:** Next.js 16 (App Router, Turbopack, TypeScript), React 19, Tailwind CSS v4, Lucide Icons.
- **Banco de Dados Relacional:** Turso (`@libsql/client`, SQLite distribuído na Edge) com inicialização e migração idempotente de schema.
- **Cache & Rate Limiting:** Upstash Redis via REST API (zero dependência extra) para cache de leitura de links públicos e controle de taxa por IP.
- **Armazenamento de Mídia (Opcional):** Compatível com S3 / Cloudflare R2 (`@aws-sdk/client-s3`) com limpeza automática de objetos substituídos ou removidos e fallback inline comprimido.
- **Deploy:** Vercel (Serverless / Edge-friendly).

## Principais Recursos Técnicos

- **Gestão Multi-Tenant de Ordens de Serviço:**
  - Isolamento por conta/estabelecimento (`shop_id`) em todas as operações autenticadas.
  - IDs internos baseados em UUID (`crypto.randomUUID`) desacoplados do número sequencial visual da OS.
  - Filtros combinados por status, período/intervalo de datas, cliente, responsável e ordenação, com paginação client-side.
  - Suporte a múltiplos itens/serviços, descontos, parcelamento no cartão de crédito com tabela configurável de taxas da maquininha (`1x`–`12x`) e controle de responsáveis.
- **Cadastro de Clientes:**
  - O cliente entra no cadastro ao criar a OS, sem formulário extra. O WhatsApp identifica o cliente. Sem WhatsApp, vale o nome.
  - Sugestões no campo de nome da OS e tela `/clientes` com busca, observação e histórico de OS.
- **Compartilhamento Público & Tempo Real:**
  - Quem abre o link vê só o resumo. A nota completa e a aprovação pedem os 4 últimos números do WhatsApp do cliente. O aparelho fica liberado por 30 dias.
  - A nota aceita 5 tentativas a cada 15 minutos e 20 por dia. Com o Turso, a contagem fica no banco.
  - Links curtos com códigos aleatórios criptográficos de 12 caracteres (`crypto.randomInt`).
  - Estratégia *cache-aside*: leituras públicas consultam primeiro o Redis e fazem fallback para o Turso (reaquecendo o cache).
  - Atualização automática inteligente na visualização do cliente (revalidação em `visibilitychange`/`focus` e polling leve pausado em segundo plano ou em status finais).
  - Impressão / exportação em PDF otimizada em folha A4 completa (`@media print`).
- **Verificação Criptográfica de Garantia:**
  - Assinatura **HMAC-SHA256** gerada no servidor sobre o snapshot canônico dos dados críticos da OS (estabelecimento, cliente, itens, valores, emissão e validade calculada na emissão). O prazo mostrado ao cliente conta da entrega.
  - Código legível de autenticidade + QR Code gerado client-side (`qrcode`) apontando para a rota pública de verificação (`/verificar/[code]`), onde o servidor recalcula e valida a assinatura com `crypto.timingSafeEqual`.
- **Processamento de Imagens Client-Side:**
  - Compressão nativa via `<canvas>` para WebP (fallback JPEG) em 720p (lado maior até `1280px`) para anexos de OS.
  - Recorte interativo quadrado (`1:1`) com arrastar e zoom para logotipo do estabelecimento (`320×320`).
- **Assistente Interativo Local:**
  - Base de conhecimento em árvore de decisão + busca por palavras-chave executada 100% no cliente (zero custo de API externa).

## Segurança & Privacidade

- **Autenticação:** hash de senha com `crypto.scryptSync` + salt aleatório de 16 bytes e comparação em tempo constante (`crypto.timingSafeEqual`). Sessões persistidas via hash SHA-256 em cookie `HttpOnly; SameSite=Lax; Secure`.
- **Proteção de Dados Pessoais (PII):** criptografia em repouso (**AES-256-GCM**) para números de telefone no banco relacional e mascaramento automático antes de persistir ou retornar em rotas públicas.
- **Controle de Abuso:** rate limiting distribuído via Redis (`INCR` + `EXPIRE`), validação de limites de tamanho de payload e sanitização de entradas no servidor.

## Variáveis de Ambiente

Crie um arquivo `.env.local` (nunca versionado) com as variáveis desejadas:

```env
# Banco principal (Turso / libSQL)
TURSO_DATABASE_URL=
TURSO_AUTH_TOKEN=

# Cache e rate limiting (Upstash Redis REST)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# Segredos criptográficos (assinatura HMAC da garantia e criptografia PII)
WARRANTY_SIGNING_SECRET=
DATA_ENCRYPTION_KEY=

# Storage S3/R2 (opcional)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET_NAME=
R2_PUBLIC_URL=
```

> Sem as variáveis do Turso configuradas, a aplicação inicia em modo local (`localStorage`) para desenvolvimento rápido.

## Desenvolvimento Local

```bash
npm install
npm run dev
```

Testes (não acessam serviços reais). `npm test` roda as duas suítes: `test:contract` (`tests/`) e `test:app` (`tests/app/`):

```bash
npm test
```

Build de produção:

```bash
npm run build
npm start
```
