# Tarefa 3: explicação

**O que faz:** quem abre o link vê só o resumo da OS. A nota completa pede os 4 últimos números do WhatsApp do cliente.

## Problema, antes e agora

| Situação | Antes | Agora |
|---|---|---|
| Alguém recebe o link encaminhado | Via nome, fotos, defeito e valores | Vê a loja, o número da OS, o status e a garantia |
| Aprovar o orçamento | Bastava ter o link | Exige os 4 números |
| QR Code da nota impressa | Mostrava os dados do cliente | Mostra a autenticidade e a garantia |
| OS sem telefone | O link abria tudo | O link mostra só o resumo, e a loja não consegue enviá-lo |

## O código

`src/lib/kv.ts`, `toLockedRecord`: monta a resposta bloqueada campo por campo. Um campo novo na OS não vaza sozinho.

`src/lib/note-attempts.ts` (novo): a contagem de tentativas fica no banco, na tabela `note_access_attempts`. Reiniciar o servidor ou perder o Redis não a apaga.

`src/lib/note-access.ts` (novo): a prova de acesso.
```ts
// Assina o código da nota, o prazo e os 4 números. O cookie leva só o prazo e a assinatura.
.update(`${code.toLowerCase()}.${expiresAtMs}.${phoneLastDigits}`)
```
```ts
if (!withinShort) return "Muitas tentativas. Aguarde 15 minutos."; // para aqui: não conta no limite diário
```

`src/app/api/os/[code]/access/route.ts` (novo): o desbloqueio.
```ts
const blocked = await countUnlockAttempt(code);              // conta antes de comparar
if (blocked) return fail(blocked, 429);                      // bloqueado: nem compara
if (!timingSafeSecretCompare(typed, expected)) { /* 403 */ } // compara em tempo constante
```

`src/app/api/os/[code]/route.ts`: a aprovação lê o telefone do banco, e não do cache, antes de conferir a prova.

A aprovação também só vale para a versão que o cliente viu: o `UPDATE` tem `AND updated_at = ?`. Se a loja mudou o preço, o cliente recebe "A nota mudou. Confira os valores e aprove de novo.".

`src/lib/order-edit-store.ts` (novo): a edição da loja grava só se ninguém mudou a OS depois da leitura. Se mudou, relê a OS e reaplica só os campos que a loja enviou, com no máximo 3 gravações. Assim, a aprovação do cliente não se perde.

`src/app/api/orders/[id]/route.ts`: salvar a OS zera as tentativas do link.

`src/lib/format.ts`, `canSendOrderLink`: sem 10 dígitos no telefone, a loja vê "Cadastre o WhatsApp do cliente para enviar o link.".

## Escolhas
- **4 números, e não senha:** o cliente já sabe a resposta e não cria conta.
- **Limites:** 5 tentativas a cada 15 minutos e 20 por dia, por nota. O aparelho liberado não é afetado e vale por 30 dias.
- **A troca do telefone** invalida a prova antiga. A aprovação é recusada na hora, e a leitura volta bloqueada em até 60 segundos.

## Limites aceitos
- Quem conhece o telefone do cliente consegue abrir a nota.
- Quem tem o link pode gastar as tentativas do dia. A loja libera ao salvar a OS.
- Com 20 tentativas por dia, quem tentar todo dia sem repetir números tem cerca de 6% de chance de acertar em 30 dias.
- Se a loja mudar o preço no momento da aprovação, o cliente pode ver o valor antigo por até 60 segundos. A aprovação é recusada nesse intervalo.
- As fotos têm endereço próprio e aleatório. Quem abriu a nota e copiou o endereço de uma foto continua a vê-la.

## Sobra algo solto? Abre brecha?
- As contagens vencidas somem na tentativa seguinte. São no máximo 2 linhas por nota, sem dado do cliente.
- O revisor de segurança repetiu os ataques com as rotas reais e não abriu nem aprovou nenhuma nota sem os 4 números.

## Revisão e provas
- A segurança achou três fraquezas na primeira versão: a contagem que podia zerar sem o Redis, a aprovação de um preço que mudou e a edição que desfazia a aprovação. As três estão corrigidas e têm testes.
- **Telas:** sem teste automático no repositório. Foram conferidas num navegador na tarefa 4, que também corrigiu a largura da nota bloqueada no celular.
- A suíte tem 241 testes e todos passam. Dos 14 erros colocados de propósito numa cópia, 13 foram pegos. O outro não muda o comportamento: duas partes do código reiniciam a janela vencida.
- **Exceção:** `api/orders/[id]/route.ts` tem 211 linhas, 11 acima do limite. Ele diminuiu nesta tarefa.
