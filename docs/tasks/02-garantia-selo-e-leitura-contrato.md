# Tarefa 2: a garantia, o selo e a leitura das ordens

## Objetivo e porquê
Quatro erros da avaliação de 2026-12-29:
- A garantia conta desde a criação da OS. O usuário decidiu: ela conta **desde a entrega**, só para as OS ainda não entregues.
- A troca do nome ou do documento da loja invalida os selos antigos.
- Se o Redis cair, a nota pública não abre, mesmo com o banco no ar. O cache também guarda dados velhos por 180 dias.
- A lista mostra só as 500 ordens mais novas.

## Decisões
- `delivered_at` guarda a data de entrega. OS já entregue antes desta tarefa fica com `delivered_at` nulo e mantém a regra antiga (prazo contado de `issuedAt`).
- O selo guarda o nome e o documento da loja usados na assinatura. O conteúdo assinado (`v: 1`) **não muda**: os selos antigos continuam válidos.
- **O prazo da garantia sai do selo.** `seal.expiresAt` continua gravado e assinado como hoje, só para a assinatura. As telas calculam o prazo por `deliveredAt`. Assim, marcar "entregue" não troca o código de autenticidade da nota já impressa.
- Com o banco configurado, o cache vale 60 segundos e usa a chave `osfacil:v2:<código>`. Sem o banco, o Redis é o único armazenamento: a chave `osfacil:v1:` e os 180 dias ficam, e a falha do Redis continua a dar erro. Com o banco e sem o Redis configurado, não há cache: a memória do processo não é usada para notas.

## Reaproveitar
`src/lib/warranty.ts`, `src/lib/kv.ts`, `src/lib/db.ts` (`ensureSchema`, `rowToOrder`), `src/lib/format.ts` (`formatDate`), `isTursoConfigured`.

## Onde cada peça vai
- `src/types/os.ts`: `ServiceOrder.deliveredAt?: string`; `WarrantySeal.shopName?: string` e `WarrantySeal.shopDocument?: string`.
- `src/lib/warranty-period.ts` (novo, sem `crypto`, usado na tela e no servidor):
  - `resolveDeliveredAt({ previousStatus, previousDeliveredAt, nextStatus, nowIso }): string | undefined`; `previousStatus` é `undefined` na criação.
  - `describeWarrantyPeriod(order, now?: Date): string`, com `order` do tipo `Pick<ServiceOrder, "status" | "warrantyDays" | "deliveredAt"> & { warrantySeal?: { issuedAt: string } }`.
- `src/lib/db.ts`: a coluna `delivered_at TEXT` em `service_orders`, na criação e na migração idempotente; o `SELECT` de `GET /api/orders` a inclui; `rowToOrder` devolve `deliveredAt`.
- `GET /api/orders` e `OSContext.tsx`: a paginação.

## Comportamentos: garantia
1. `resolveDeliveredAt`: o status passa a `entregue` (de outro status ou na criação) → `nowIso`.
2. O status continua `entregue` → o valor anterior, mesmo ausente (OS antiga fica sem data).
3. O status novo não é `entregue` → `undefined`. Se a loja voltar para `entregue`, vale a nova data.
4. A data-base da garantia é `deliveredAt`; numa OS `entregue` sem `deliveredAt` (antiga), é `warrantySeal.issuedAt`. O fim é a data-base mais `warrantyDays` dias de 24 horas.
5. `computeWarrantyExpiration` e `createWarrantySeal` continuam a calcular `expiresAt` como hoje.
6. `POST /api/orders` e `PATCH /api/orders/[id]` gravam `delivered_at` pela regra dos itens 1 a 3 e devolvem `deliveredAt`. Todas as leituras de OS também o devolvem (ausente se nulo). `deliveredAt` no corpo do pedido é ignorado.
7. A aprovação pública (`PATCH /api/os/[code]`) não muda `delivered_at` nem o selo.
8. `describeWarrantyPeriod` devolve, nesta ordem de checagem: `cancelada` → "Garantia cancelada"; `warrantyDays` ≤ 0 → "Sem prazo de garantia"; não entregue → "Garantia de N dias a partir da entrega"; entregue sem data-base válida → "Garantia de N dias"; fim igual a `now` ou depois → "Garantia válida até DD/MM/AAAA"; fim antes de `now` → "Garantia expirada em DD/MM/AAAA". Com 1 dia, o texto usa "1 dia". A data usa sempre o fuso `America/Sao_Paulo`.
9. `WarrantyBadge`, o rodapé de `os/[id]` e `verificar/[code]` usam `describeWarrantyPeriod`. Nenhuma tela lê `seal.expiresAt`. No comprovante, o texto aparece uma vez: no `WarrantyBadge` quando há selo, e no rodapé só quando não há selo e `warrantyDays` é maior que 0. O selo visual de "expirada" segue o mesmo cálculo.
10. No modo local, `OSContext` calcula `deliveredAt` com `resolveDeliveredAt`, e `POST /api/os` aceita `order.deliveredAt` só com status `entregue` e no formato de `toISOString()`; fora disso, descarta o campo.

## Comportamentos: selo
11. `createWarrantySeal` grava `shopName` e `shopDocument` (texto vazio se não houver) no selo.
12. `verifyWarrantySeal` confere com `seal.shopName` e `seal.shopDocument` quando `shopName` existe, mesmo com `shopDocument` vazio. Sem `shopName`, usa o nome e o documento atuais, como hoje.
13. `PUT /api/shop`: quando o nome ou o documento muda, os selos da loja sem `shopName` **que conferem com os dados anteriores** recebem esses dados anteriores, na mesma transação (`db.batch(..., "write")`) da troca. Selo que já não conferia fica como está. A atualização de cada selo só vale se ele ainda não tiver `shopName`.
14. Depois da troca do nome, `GET /api/os/[code]` devolve `verified: true` para a nota emitida antes, com selo antigo (sem `shopName`) ou novo.
15. `verificar/[code]` mostra o nome e o documento do selo quando `shopName` existe (documento vazio não aparece); senão, os atuais.

## Comportamentos: leitura
16. Com o banco, `getSharedOrder` devolve `null` quando o Redis falha, e `GET /api/os/[code]` responde 200 com os dados do banco. A OS e a loja vêm de um único `db.batch(..., "read")`, para a troca do nome não misturar dados. Toda chamada ao Redis tem limite de 2 segundos (`AbortSignal.timeout`); o tempo esgotado conta como falha.
17. Com o banco, `PATCH /api/os/[code]` aprova e responde 200 mesmo quando o Redis falha na leitura ou na gravação. O status no banco fica `aprovada`.
18. Com o banco, `saveSharedOrder` grava em `osfacil:v2:<código minúsculo>` com `EX 60`. Sem o banco, `osfacil:v1:<código>` com `EX 15552000`. `getSharedOrder` lê só a chave do modo atual.
19. `deleteSharedOrder` apaga as chaves `v1` e `v2`.
20. `GET /api/orders` devolve até 500 ordens, por `created_at` e depois `id`, ambos decrescentes, e `nextCursor`: texto quando há mais ordens, `null` quando acabou (com exatamente 500 ordens, `null`).
21. `GET /api/orders?cursor=<nextCursor>` devolve a página seguinte, sem repetir nem pular ordens com o mesmo `created_at`. `cursor` vazio é a primeira página. Cursor malformado → 400 "Paginação inválida.".
22. `OSContext` pede as páginas até `nextCursor` nulo antes de marcar `hydrated`. Se uma página depois da primeira falhar, inclusive por `fetch` rejeitado, ficam as já lidas, o contexto expõe `ordersIncomplete: true` e `/app` mostra "Não foi possível carregar todas as ordens. Atualize a página.".

## Nunca
- N1. A assinatura de um selo já emitido nunca muda por causa desta tarefa, sem edição da OS. Mudar só o status nunca muda `signature` nem `authCode`.
- N2. O cursor nunca devolve ordem de outra loja: o filtro `shop_id` vale em todas as páginas.
- N3. A troca do nome da loja A nunca altera selos da loja B.
- N4. Uma alteração no nome, no item ou no valor da OS direto no banco nunca passa na verificação.

## Corridas em par
- Trocar o nome da loja × editar a OS: a edição grava um selo com `shopName`; a troca só toca selo sem `shopName`. Os dois resultados verificam.
- Editar × marcar entregue: vale a última gravação, como hoje para o status. `status` e `delivered_at` vão na mesma instrução SQL e nunca se contradizem.
- Aprovar × aprovar: a segunda recebe 409, como hoje.

## Testes
Use `tests/support/` da tarefa 1. O dublê do Redis é o `fetch` global. Itens 9, 10 (contexto), 15 e 22 são de tela: o revisor lê.

## Não mexer
Bloqueio do link (tarefa 3), clientes (tarefa 4), `src/app/api/auth/demo` (a OS de exemplo segue a regra antiga), `docs/`, `package.json`.
