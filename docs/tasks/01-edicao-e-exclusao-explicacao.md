# Tarefa 1: explicação

**O que faz:** salvar ou excluir uma OS não perde mais dados sem a loja saber.

## Problema, antes e agora

| Problema | Antes | Agora |
|---|---|---|
| O servidor recusa a edição ou a exclusão | O app mostrava sucesso | O app mostra o erro e mantém o que a loja digitou |
| A loja apaga um campo opcional ou a última foto | O valor antigo voltava | O valor é apagado no banco |
| O cliente aprova durante a edição | Salvar desfazia a aprovação | Salvar envia só o que a loja mudou |
| As fotos não carregam na tela de edição | O formulário abria sem as fotos | O formulário não abre e oferece "Tentar de novo" |
| "Nova OS" depois de criar uma OS | A tela podia reabrir com os dados anteriores | A tela abre limpa |
| Editar uma OS sem responsável | O primeiro técnico entrava sozinho | O campo fica vazio |

## O código

`src/lib/order-requests.ts` (novo): as chamadas ao servidor.
```ts
// Troca cada `undefined` por `null`. O JSON descarta `undefined`, e o servidor entendia "não mude".
value === undefined ? null : value,

// Sucesso termina aqui. 404 também: a OS já não existe. Qualquer outra resposta vira erro.
if (response.ok || response.status === 404) return;
throw await readFailure(response, DELETE_ORDER_MESSAGE);
```

`src/lib/order-changes.ts` (novo): o que a loja mudou.
```ts
// Compara o conteúdo de cada campo com o da OS carregada e guarda só os diferentes.
if (JSON.stringify(original[key]) !== JSON.stringify(edited[key])) {
  changes[key] = edited[key];
}
```

`src/context/OSContext.tsx`: a lista na tela muda só depois da resposta.
```ts
await sendOrderDeletion(id); // se falhar, lança o erro e a linha que remove a OS da lista não roda
```

`src/app/editar/[id]/page.tsx`: de onde vem a OS do formulário.
```ts
// Com o banco, usa a OS completa do servidor. A da lista não tem fotos.
const order = dbConfigured ? fullOrder : listOrder;
```

`src/app/os/[id]/page.tsx`: `runOrderAction` executa cada botão de status e pagamento e mostra o erro.
`src/app/configuracoes/page.tsx`: "Salvo" aparece só quando o servidor grava.

## Escolhas
- **As rotas não mudaram.** O servidor já entendia `null` como "apague".
- **As chamadas saíram do contexto do React.** Assim os testes rodam sem navegador.
- **Enviar só o que mudou** substituiu a ideia de recarregar a OS antes de salvar, que ainda deixaria um intervalo para a aprovação se perder.
- **Desmarcar "pago"** mantém a forma de pagamento. Apagá-la tiraria a taxa do cartão e mudaria o total.
- **`vitest` 4**, só para desenvolvimento. A versão 5 exige `@types/node` 22 ou mais novo.
- **Exceção:** `OrderForm.tsx`, `OSContext.tsx` e duas páginas já passavam de 200 linhas. Esta tarefa não os divide.

## Sobra algo solto? Abre brecha?
- Não sobra nada solto: a exclusão e a troca de fotos usam as mesmas rotas de antes.
- Não abre brecha: nenhuma rota mudou. Um teste prova que a loja A não lê, edita nem exclui a OS da loja B.

## Revisão e provas
- O revisor achou um bloqueio: salvar podia apagar as fotos que não carregaram. Está corrigido.
- 53 testes passam, e a compilação de produção termina sem erro. 10 erros colocados de propósito numa cópia foram pegos.
- **Sem prova automática:** as telas. Elas foram conferidas só por leitura, não no navegador.
