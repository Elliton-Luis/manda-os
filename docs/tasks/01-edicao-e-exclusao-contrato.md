# Tarefa 1: a edição e a exclusão não perdem dados

## Objetivo e porquê
A loja edita ou exclui uma OS, o servidor recusa e o app mostra sucesso. A loja perde a edição sem saber. Além disso, apagar um campo opcional na edição não tem efeito, porque `JSON.stringify` descarta `undefined` e o servidor entende "não mude".
Fonte: avaliação aprovada pelo usuário em 2026-12-29.

## Decisões
- O servidor já entende `null` como "apague" (`clampStr(null)` dá vazio e `sanitizePhotosArray(null)` dá lista vazia). A correção fica no cliente. **Não mude as rotas.**
- As chamadas HTTP saem de `OSContext.tsx` para um módulo sem React, que o teste consegue chamar.

## Reaproveitar
- `src/context/OSContext.tsx`: `updateOrder`, `deleteOrder`, `updateShop`, `toggleOrderPaid`, `NewOrderInput`.
- `src/components/OrderForm.tsx`: o aviso `submitError`.

## Onde cada peça vai
`src/lib/order-requests.ts` (novo) exporta exatamente:
- `sendOrderUpdate(orderId: string, changes: Partial<Omit<ServiceOrder, "id" | "number" | "createdAt" | "updatedAt">>): Promise<ServiceOrder>`
- `sendOrderDeletion(orderId: string): Promise<void>`
- `sendShopUpdate(profile: ShopProfile): Promise<ShopProfile>`

Os tipos vêm de `@/types/os`. O módulo não importa o contexto.

## Comportamentos
1. `sendOrderUpdate` faz `PATCH /api/orders/<id codificado com encodeURIComponent>` com JSON e devolve o campo `order` da resposta.
2. Chave presente em `changes` com valor `undefined` vai no corpo como `null`. Vale só para as chaves do primeiro nível.
3. Chave ausente em `changes` fica ausente no corpo.
4. `sendOrderDeletion` faz `DELETE /api/orders/<id codificado>` e termina sem valor quando a resposta é de sucesso.
5. `sendOrderDeletion` com resposta 404 termina sem erro: a OS já não existe.
6. `sendShopUpdate` faz `PUT /api/shop` com o perfil em JSON e devolve o campo `shop` da resposta.
7. Resposta de falha (fora 200-299, salvo o item 5) lança `Error` com o texto do campo `error` do JSON.
8. Falha sem JSON válido, ou sem o campo `error` em texto não vazio, lança `Error` com a mensagem padrão: "Não foi possível salvar a OS.", "Não foi possível excluir a OS." ou "Não foi possível salvar os dados da loja.".
9. `fetch` que rejeita lança `Error("Sem conexão. Verifique a internet e tente novamente.")` nas três funções.
10. `PATCH /api/orders/[id]` com `null` em `itemDetails`, `technicalNotes`, `estimatedDelivery`, `assignedTo`, `paymentMethod` e `photos` apaga cada um no banco. Já funciona; o teste protege.
11. `PATCH` sem essas chaves mantém os valores no banco. Já funciona; o teste protege.
12. No contexto, quando a chamada falha, a lista `orders` e o `shop` ficam como estavam, e o erro sobe para quem chamou.
13. Em `OrderForm`, a falha ao salvar ou excluir mostra a mensagem na tela e não troca de página. O formulário mantém o que a loja digitou. O erro da exclusão aparece logo abaixo do botão "Excluir", e o de salvar fica junto do botão "Salvar". Os dois usam `role="alert"`.
14. Em `os/[id]/page.tsx`, a falha ao mudar o status, marcar pago ou aprovar como loja mostra a mensagem num aviso `role="alert"` fora da impressão (`no-print`). O aviso some na próxima ação com sucesso. Todos os botões e o `select` passam por **uma** função que trata o erro.
15. A verificação automática da aprovação em `os/[id]/page.tsx` ignora a falha em silêncio: ela tenta de novo em 20 segundos.
16. Em `configuracoes/page.tsx`, a falha ao salvar mostra a mensagem e não mostra sucesso.
17. Desmarcar "pago" envia só `{ paid: false }`. A forma de pagamento e as parcelas ficam. Marcar "pago" continua a enviar `paid: true` e a forma de pagamento atual, ou "PIX".
18. Em `editar/[id]/page.tsx`, com o banco configurado, o formulário só abre com a OS completa de `GET /api/orders/[id]`. A OS da lista não tem fotos e nunca vai para o formulário. Se a carga falhar (resposta de erro ou rede), a tela mostra "Não foi possível carregar a OS." em `role="alert"`, com o botão "Tentar de novo". Uma nova carga com o formulário já aberto não o fecha nem troca o que a loja digitou. No modo local, nada muda.
19. Ao editar, `OrderForm` envia só os campos que mudaram em relação à OS carregada. A regra fica em `src/lib/order-changes.ts` (novo), que exporta `pickChangedFields<Fields extends object>(original: Partial<Fields>, edited: Fields): Partial<Fields>`:
    - compara cada chave de `edited` com a mesma chave de `original`, pelo conteúdo (listas e objetos pelo JSON);
    - devolve só as chaves diferentes, com o valor de `edited`; ausente e `undefined` são iguais;
    - uma chave que tinha valor e agora é `undefined` **fica presente** com `undefined` (o item 2 a transforma em `null`);
    - chave que só existe em `original` é ignorada; os dois parâmetros não mudam.
    Sem nenhuma mudança, `OrderForm` não chama o servidor e volta para a OS.
20. O `cacheComponents` do Next mantém a tela anterior viva. `nova/page.tsx` e `editar/[id]/page.tsx` usam `useRouter().bfcacheId` como `key` do conteúdo: cada nova visita começa limpa e carrega a OS de novo. Voltar pelo navegador mantém o que estava na tela.
21. A sugestão do primeiro técnico como responsável vale só para OS nova. Editar uma OS sem responsável abre o campo vazio.

## Nunca
- N5. Salvar uma edição nunca desfaz um campo que a loja não mudou no formulário. Exemplo: o cliente aprova durante a edição do preço, e o status continua `aprovada`.
- N1. A loja A nunca edita, lê nem exclui a OS da loja B: a resposta é 404 com "Ordem não encontrada.", e a linha da loja B fica igual no banco.
- N2. O app nunca remove da tela uma OS que o servidor não excluiu.
- N4. Salvar uma OS nunca apaga fotos que a tela não conseguiu carregar.
- N3. A última foto removida na edição nunca volta: `photos: undefined` presente em `changes` vira `null`.

## Corridas em par
- Excluir × excluir a mesma OS: a segunda recebe 404 e termina como sucesso (item 5).
- Editar × aprovar pelo link: a aprovação fica, salvo se a loja mudou o status no formulário.
- Editar × excluir: a edição recebe 404 e mostra "Ordem não encontrada.".

## Testes
- Pasta `tests/`, com `vitest` (`vitest.config.mts` pronto; `@` aponta para `src`).
- Itens 1 a 9 e N3: dublê de `fetch` global.
- Itens 10, 11 e N1: chamam os handlers reais com um banco SQLite temporário (`TURSO_DATABASE_URL=file:...`, na pasta temporária do sistema) e um dublê de `getAuthenticatedContext` de `@/lib/auth`. Ponha a preparação em `tests/support/`: as próximas tarefas a usam.
- O item 19 é função pura. N5 tem um teste que junta `pickChangedFields` com o `PATCH` real. Itens 12 a 18 e 20 são de tela. Não há ambiente de navegador nos testes; o revisor confere por leitura.

## Não mexer
Rotas em `src/app/api/`, modo local (sem banco), aparência das telas, `docs/`, `package.json`.

## Cuidados
- `AGENTS.md` manda ler o guia do Next em `node_modules/next/dist/docs/` antes de escrever código Next.
- Os arquivos de tela já passam de 200 linhas. Não os divida nesta tarefa.
