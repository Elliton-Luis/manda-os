# Tarefa 4: explicação

**O que faz:** o cliente entra no cadastro sozinho quando a loja cria a OS. A loja ganha sugestões no campo de nome e a tela `/clientes`.

## Problema, antes e agora

| Situação | Antes | Agora |
|---|---|---|
| Cliente que volta | A loja digitava nome e WhatsApp de novo | Digita 2 letras e toca na sugestão |
| Histórico do cliente | Não existia | `/clientes` mostra as OS, o valor e o status |
| OS antigas | Sem cliente | O app liga cada uma ao cliente quando a loja abre a lista |

## O código

`src/lib/customer-identity.ts`: decide se duas OS são do mesmo cliente. Vale o WhatsApp. Sem WhatsApp, vale o nome. O banco guarda uma assinatura do número, e não o número, para comparar.

`src/lib/order-edit-store.ts`: se o nome ou o WhatsApp da OS indicam outro cliente, a gravação da OS já limpa a ligação antiga. Assim, a OS nunca fica com o cliente errado.

`src/lib/customer-links.ts`, `linkOrderCustomer`: liga a OS ao cliente certo depois da gravação. São até quatro comandos numa operação única do banco:
1. Se a OS era a única do cliente, o cadastro dele recebe o WhatsApp novo e não duplica.
2. Se falta o cliente, cria.
3. Liga a OS.
4. Apaga o cliente anterior só se ele ficou sem OS, sem observação e com o nome que veio da OS.

Se outra gravação entrar no meio, nada fica errado: a OS fica sem cliente, e a próxima abertura da lista faz a ligação.

`src/lib/customer-backfill.ts`, `linkOrdersWithoutCustomer`: liga as OS antigas, até 1.000 por vez. Rodar de novo não cria nada.

`src/lib/customers.ts`, `updateCustomer`: grava só se ninguém mudou o cadastro depois da leitura. Se mudou, relê e aplica só o que a loja editou.

`src/lib/kv.ts`, `toPublicRecord`: remove `customerId` da nota pública.

`src/components/CustomerNameField.tsx`: as sugestões. Funciona com toque e com teclado.
```ts
onMouseDown={(event) => event.preventDefault()} // o campo não perde o foco, e o toque chega à sugestão
```

`src/lib/db.ts`: cria a tabela `customers` e a coluna `customer_id`. A migração agora ignora só o erro de coluna repetida. Antes, ignorava qualquer erro.

## Escolhas
- **Sem formulário de cadastro:** a loja já digita os dados na OS. Um segundo cadastro seria trabalho repetido.
- **O nome que a loja corrige no cadastro vence.** Trocar o telefone na OS não desfaz a correção.
- **O telefone fica cifrado** no banco, como nas OS.
- **Editar o cliente não altera as OS dele:** a nota entregue continua como foi emitida.
- **Se o cadastro do cliente falhar, a OS é salva mesmo assim.** O app a liga ao cliente na próxima abertura da lista.

## Limites aceitos
- Não há botão para excluir cliente.
- Dois clientes sem WhatsApp e com o mesmo nome contam como um só.
- O cadastro exige conta. No modo local, sem banco, ele não aparece.
- Corrigir o nome só na OS não muda o cadastro. A loja o corrige em `/clientes`, no botão "Editar".
- Se duas gravações se cruzarem, pode sobrar um cliente sem OS. Nenhum dado se perde.
- Uma loja com mais de 1.000 OS antigas completa o histórico em mais de uma abertura da lista.

## Sobra algo solto? Abre brecha?
- Uma loja nunca lê, edita nem recebe sugestão de cliente de outra. Toda consulta filtra pela loja da sessão.
- Apagar ou recriar a conta demo apaga também os clientes dela.

## Revisão e provas
- A segurança devolveu a primeira versão por quatro defeitos: três gravações simultâneas que trocavam ou perdiam dados e uma lentidão na ligação das OS antigas. A ligação foi refeita. Com 2.000 OS, o tempo caiu de 43 para cerca de 6 segundos.
- A suíte tem 366 testes e todos passam. Os testes pegaram todos os erros colocados de propósito numa cópia.
- As telas foram conferidas num navegador, em tamanho de celular e com banco temporário: clientes, sugestões, nota bloqueada, abertura, aprovação e QR Code. A conferência achou três defeitos visuais no celular, já corrigidos.
