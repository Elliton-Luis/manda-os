# mandaOS — Ordens de Serviço Simplificadas

Sistema **low-cost e ultra-rápido** de Ordens de Serviço (OS) em estilo Apple Glass, feito para assistências técnicas, oficinas e prestadores de serviço criarem comprovantes profissionais em segundos e mandarem direto no **WhatsApp** do cliente.

## Funcionalidades

- **Painel enxuto (`/`)**:
  - Lista limpa com busca instantânea, 3 abas (`Abertas`, `Prontas`, `Todas`), resumo financeiro expansível sob demanda, atalho rápido de edição ao lado do nome e envio direto no **WhatsApp**.
- **Criação e Edição Rápida (`/nova` e `/editar/[id]`)**:
  - Formulário focado no essencial (cliente, WhatsApp com máscara, item/serviço, descrição e valores), com opções avançadas recolhidas em `Mais opções`.
- **Comprovante / Visão do Cliente (`/os/[id]`)**:
  - Links curtos reais (`/os/<codigo>`) com persistência via **Upstash Redis** na Vercel.
  - Atualização em tempo real do status, aprovação de orçamento pelo cliente, botão **PDF / Imprimir** otimizado e **Falar com a loja**.
  - Segurança na API com `ownerToken` (SHA-256 + `timingSafeEqual`), códigos criptográficos de 8 caracteres, rate limit por IP, limite de payload (16 KB) e máscara de telefone na visão pública.
- **Configurações da Loja (`/configuracoes`)**:
  - Dados do estabelecimento que aparecem no comprovante enviado ao cliente.

## Stack

- [Next.js](https://nextjs.org/) (App Router + TypeScript)
- [Tailwind CSS](https://tailwindcss.com/)
- [Lucide React](https://lucide.dev/)
- [Upstash Redis](https://upstash.com/) (via REST API, zero dependências extras)

## Como rodar localmente

```bash
npm install
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000).
