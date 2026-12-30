# Tarefa 2: explicação

**O que faz:** a garantia conta desde a entrega, o selo sobrevive à troca do nome da loja, a nota abre sem o Redis e a lista mostra todas as ordens.

## Problema, antes e agora

| Problema | Antes | Agora |
|---|---|---|
| Início da garantia | A criação da OS | A entrega. OS entregue antes desta tarefa mantém o prazo antigo |
| Troca do nome ou do documento da loja | A nota antiga virava "não verificada" | O selo guarda os dados da loja que o assinou |
| Redis fora do ar | A nota não abria | A nota vem do banco |
| Dados no cache | Até 180 dias | Até 60 segundos, quando há banco |
| Loja com mais de 500 ordens | As mais antigas sumiam | O app lê todas as páginas |

## O código

`src/lib/warranty-period.ts` (novo): a data de entrega e o texto da garantia.
```ts
if (nextStatus !== "entregue") return undefined;              // saiu de "entregue": a data some
if (previousStatus === "entregue") return previousDeliveredAt; // já estava entregue: a data não muda
return nowIso;                                                 // acabou de ser entregue: grava agora
```

`src/lib/seal-signer.ts` (novo): de quem é a assinatura.
```ts
if (seal?.shopName === undefined) return currentShop; // selo antigo: usa os dados atuais da loja
return { name: seal.shopName, document: seal.shopDocument ?? "" }; // selo novo: usa os dados guardados
```

`src/lib/shop-seals.ts` (novo) e `api/shop`: a troca do nome.
```ts
// Só os selos antigos que ainda conferem recebem o nome anterior.
order.warrantySeal?.shopName === undefined && verifyWarrantySeal(order, previousShop)
// A troca do nome e os selos são gravados juntos. Se um falhar, nada muda.
await db.batch([shopStatement, ...sealStatements], "write");
```

`src/lib/warranty.ts`: marcar "entregue" não troca o código impresso.
```ts
if (kept.signature === previousSeal.signature) return kept; // o conteúdo é o mesmo: mantém a assinatura
```

`src/lib/kv.ts`: o cache.
```ts
if (!isTursoConfigured()) throw error; // sem banco, o Redis é o único armazenamento: o erro aparece
return null;                           // com banco, a leitura segue para o banco
```

`src/lib/order-pagination.ts` (novo): lê 501 linhas e devolve 500. A linha a mais diz se há outra página.

## Escolhas
- **O prazo saiu do selo.** Se a data de entrega entrasse na assinatura, marcar "entregue" trocaria o código da nota já impressa.
- **O conteúdo assinado não mudou.** Os selos já emitidos continuam a conferir.
- **O cache ficou, com 60 segundos.** Sem ele, cada cliente com a nota aberta leria o banco a cada 15 segundos.
- **Exceção:** `db.ts`, `kv.ts`, as rotas de ordens e as telas já passavam de 200 linhas. As peças novas ficaram em arquivos próprios.

## Sobra algo solto? Abre brecha?
- As cópias antigas no Redis (`osfacil:v1:`) não são mais lidas quando há banco e expiram sozinhas em até 180 dias.
- Não abre brecha: o filtro da loja vale em todas as páginas e na troca do nome. Os testes provam os dois casos.

## Revisão e provas
- O revisor aprovou sem bloqueios. Os testes pegaram os 8 erros colocados de propósito numa cópia.
- A suíte tem 130 testes e todos passam; 77 são desta tarefa. Um deles aplica a migração sobre um banco no formato antigo.
- **Sem prova automática:** as telas, conferidas só por leitura.
- **Atenção:** uma nota que exista só no Redis, publicada antes de o banco ser configurado, deixa de abrir.
