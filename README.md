# OS Fácil — Ordens de Serviço Simplificadas

Protótipo funcional de um sistema **low-cost e ultra-rápido** de Ordens de Serviço (OS), pensado para assistências técnicas, oficinas e prestadores de serviço gerarem comprovantes profissionais em segundos e enviarem direto no **WhatsApp** do cliente.

## Funcionalidades do Protótipo

- **Painel Principal (`/`)**:
  - Resumo rápido de OS em aberto, orçamentos aguardando aprovação, prontas para retirada e valor total.
  - Busca instantânea por cliente, telefone, número da OS ou equipamento/serviço.
  - Filtros por status e alteração de status em 1 clique.
  - Botão direto **Enviar no WhatsApp** com mensagem formatada e link do comprovante.
- **Criação e Edição Rápida (`/nova` e `/editar/[id]`)**:
  - Formulário enxuto (mobile-first) com dados do cliente, equipamento/serviço, defeito relatado, diagnóstico, lista dinâmica de peças/serviços com cálculo automático de subtotal/desconto/total, previsão de entrega, garantia e controle de pagamento.
- **Comprovante / Visão do Cliente (`/os/[id]`)**:
  - Layout profissional com a cor da marca da loja, linha do tempo visual das etapas, aprovação rápida de orçamento, cópia do link, botão **PDF / Imprimir** otimizado (`@media print`) e envio direto no **WhatsApp**.
- **Configurações da Loja (`/configuracoes`)**:
  - Personalização do nome, subtítulo, WhatsApp, endereço, CPF/CNPJ, garantia padrão, termos e cor da marca com prévia instantânea.
- **Persistência Local**:
  - Os dados ficam salvos no `localStorage` do navegador e o protótipo já vem populado com 4 ordens de serviço de exemplo para teste imediato.

## Stack

- [Next.js](https://nextjs.org/) (App Router + TypeScript)
- [Tailwind CSS](https://tailwindcss.com/)
- [Lucide React](https://lucide.dev/)

## Como rodar localmente

```bash
npm install
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000).
