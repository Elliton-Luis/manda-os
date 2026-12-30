# Junção com a master: explicação

**O que faz:** junta esta branch com os 6 commits que entraram na `master` em 16 e 18/12/2026 e faz a compilação voltar a passar.

- **Barra do celular:** vale o menu "⋯" da `master`. O atalho "Clientes" fica ao lado de "Nova OS". Em barra estreita, o botão mostra "+ OS".
- **Configurações:** ficam o tamanho da fonte e o aviso de erro ao salvar.
- **Testes:** a suíte da `master` continua em `tests/`. A desta branch foi para `tests/app/`. `npm test` roda as duas.
- **Compilação:** 11 erros de tipo em `tests/kv.test.ts` derrubavam o `next build` da `master`. O teste esperava um objeto de `checkRateLimit`, que devolve `true` ou `false`.
- **`formatCurrency`:** valor não finito agora mostra R$ 0,00.
```ts
import type { InStatement } from "@libsql/client"; // só o tipo: o `node --test` não acha esse nome em tempo de execução
```
- **Selo:** o contrato de testes agora diz que mudar o nome da loja não invalida notas antigas (tarefa 2).

## Pendência do dono
O contrato de testes pede que a observação técnica não vá para o cliente. A nota a mostra. O teste está marcado como `todo` até a decisão.
