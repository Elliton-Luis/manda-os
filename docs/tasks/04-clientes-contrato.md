# Tarefa 4: o cadastro de clientes nasce da OS

## Objetivo e porquê
Pedido do usuário em 2026-12-29: cadastro de clientes "muito simples e eficaz". A loja não ganha um passo a mais: ela cria a OS, e o cliente fica salvo.

## Decisões
- O cliente tem só nome, WhatsApp e uma observação opcional. CPF, endereço e e-mail ficam de fora.
- Dentro de uma loja, o telefone identifica o cliente. Cliente sem telefone é identificado pelo nome.
- A OS guarda o nome e o telefone que valiam na emissão. Editar o cliente **não** muda as OS antigas nem os selos.
- Não há exclusão de cliente nesta tarefa.
- Sem banco (modo local), não há cadastro de clientes: o atalho não aparece, o campo de nome não sugere e `/clientes` volta para `/app`.

## Reaproveitar
`encryptPii`, `decryptPii` e o padrão HKDF (`src/lib/crypto.ts`; exporte `getMasterSecret` e use esse segredo na chave de identidade); `getAuthenticatedContext`; `isSameOriginRequest`, `readJsonWithLimit`; `checkRateLimit`; `formatPhoneInput`, `sanitizePhone`; o visual de `src/app/app/page.tsx`; o módulo `src/lib/order-requests.ts` (tarefa 1) como modelo das chamadas do cliente.

## Onde cada peça vai
- `src/types/os.ts`: `Customer { id, name, phone, notes?, createdAt, updatedAt }` e `ServiceOrder.customerId?: string`.
- `src/lib/db.ts`: a tabela `customers` (`id` chave, `shop_id`, `name`, `phone` cifrado, `identity_key`, `notes`, `created_at`, `updated_at`), `UNIQUE(shop_id, identity_key)`; a coluna `customer_id TEXT` em `service_orders` e um índice em `(shop_id, customer_id)`. Crie o índice **depois** do `ALTER TABLE` que acrescenta a coluna: num banco já criado, o índice antes da coluna derruba `ensureSchema`. `rowToOrder` devolve `customerId`.
- `src/lib/customers.ts` (novo, servidor): `buildCustomerIdentityKey`, `linkOrderCustomer`, `listCustomers`, `updateCustomer`, `linkOrdersWithoutCustomer`.
- `src/app/api/customers/route.ts` (`GET`) e `src/app/api/customers/[id]/route.ts` (`PATCH`).
- Também mudam: `src/app/api/orders/route.ts`, `src/app/api/orders/[id]/route.ts`, `src/lib/kv.ts` (`toPublicRecord`), `src/app/api/auth/demo/route.ts` (recriar), `src/app/api/admin/shops/route.ts` (`delete_demo`) e `src/app/api/admin/backup/route.ts`.
- `src/lib/customer-requests.ts` (novo): as chamadas da tela.
- `src/lib/customer-search.ts` (novo, sem React): `searchCustomers(customers, query)`.
- `src/components/CustomerNameField.tsx` (novo): o campo de nome com sugestões.
- `src/app/clientes/page.tsx` (novo) e o atalho "Clientes" em `Navbar.tsx`.

## Comportamentos: identidade
1. `buildCustomerIdentityKey(name, phone)`: com 10 dígitos ou mais no telefone (sem o `55` inicial quando há 12 ou 13 dígitos), a chave é `phone:` mais o HMAC-SHA256 dos dígitos. Senão, é `name:` mais o HMAC do nome sem acentos, em minúsculas e com espaços simples. A chave do HMAC é HKDF com o rótulo `mandaos:customer-identity:v1`.
2. O banco guarda o telefone só cifrado. O nome e a observação ficam em texto, como o nome na OS. Telefone com menos de 10 dígitos na OS não vai para o cliente: ele fica com o telefone vazio e a chave `name:`.

## Comportamentos: a OS cria o cliente
3. `POST /api/orders` grava a OS com `customer_id` nulo e depois a liga (item 4). Se a loja já tem cliente com a chave, a OS vai para ele, e o cadastro não muda. Se não tem, cria. A resposta traz `order.customerId`. Se a gravação da OS falhar, nenhum cliente é criado.
4. `linkOrderCustomer(shopId, order, previous?)`, em `src/lib/customer-links.ts`, é a única função que liga uma OS. O `POST` e o `PATCH` a usam, depois da gravação aceita. Ela não decide com leitura anterior: um só `db.batch` de escrita traz as condições no SQL, nesta ordem:
   - a) Só com cliente anterior: se ele ainda tem a chave antiga da OS, não tem nenhuma OS e a loja não tem cliente com a chave nova, o cadastro dele recebe o novo nome, telefone e chave. Assim, cadastrar o WhatsApp depois não duplica o cliente. Se o nome do cadastro já não é o nome antigo da OS, a loja o corrigiu: o passo só roda se o nome da OS não mudou e a chave nova é `phone:`, e mantém o nome do cadastro. Se o nome da OS também mudou, é outra pessoa: o passo não roda.
   - b) Cria o cliente da chave nova, se faltar.
   - c) Liga a OS ao cliente da chave nova.
   - d) Só com cliente anterior: apaga-o se ele ainda tem a chave antiga da OS, não tem OS, não tem observação e tem o mesmo nome antigo da OS (a loja não o corrigiu).
   - Os passos a, b e c só valem se a OS ainda tem a `updated_at` gravada e `customer_id` nulo ou órfão. O passo c não muda `updated_at`.
   `PATCH /api/orders/[id]`: se a **chave** (item 1) da OS mudou, o mesmo `UPDATE` que grava a OS põe `customer_id` nulo, e a ligação roda com o cliente anterior. Se a chave não mudou e a OS tem cliente, nada muda. Se a chave não mudou e a OS não tem cliente, só liga. Corrigir o nome de uma OS com telefone não muda a chave.
5. Se a ligação falhar ou outra gravação entrar no meio, a OS fica gravada com `customer_id` nulo, a rota responde o sucesso normal sem `customerId`, e o item 9 a liga depois. O teste provoca a falha com um dublê de `@/lib/customers` ou com a interceptação do banco.
6. `GET /api/orders`, `GET /api/orders/[id]`, `POST` e `PATCH` devolvem `customerId` (ausente se nulo). `customerId` no corpo do pedido é ignorado: a ligação sai do nome e do telefone.

## Comportamentos: listar e editar
7. `GET /api/customers` → 200 `{ customers: [...] }` da loja, por nome (pt-BR, sem diferenciar acento), cada um com `id, name, phone, notes?, createdAt, updatedAt`.
8. Sem sessão → 401 "Não autenticado.".
9. `GET /api/orders` sem cursor e `GET /api/customers` ligam antes as OS da loja com `customer_id` nulo ou com o id de um cliente que não existe mais na loja. A gravação só vale para a OS que ainda está nesse estado e com a mesma `updated_at` lida. Ele cria os clientes que faltam, com o nome e o telefone da OS mais nova de cada chave. Repetir a chamada não cria nada novo. As gravações vão em lote (`db.batch`), sem consulta dentro de laço, com um `UPDATE` só para todas as OS. O cliente só é criado se uma OS do grupo ainda está no estado lido. Cada chamada liga no máximo 1.000 OS, das mais novas para as mais antigas; a próxima chamada continua. O tempo cresce na proporção do número de OS, e não ao quadrado. Assim o contexto já recebe as OS ligadas ao carregar o app. Se a ligação falhar, a leitura responde 200 mesmo assim. Ela roda também em conta pausada.
10. `PATCH /api/customers/[id]` com `name`, `phone` e `notes` → 200 `{ customer }`. Campo ausente mantém o valor; `notes` `null` ou vazio apaga. Limites: nome 80, telefone 20 e observação 300 caracteres, com corte igual ao das OS.
11. Nome vazio → 400 "Informe o nome do cliente.". Telefone preenchido com menos de 10 dígitos → 400 "WhatsApp incompleto.". Telefone vazio é aceito.
12. A nova chave já é de outro cliente da loja → 409 "Já existe um cliente com este WhatsApp." (ou "com este nome.", se ficar sem telefone), sem gravar nada. A gravação só vale se a `updated_at` do cliente ainda for a lida. Se não for, a função relê o cliente e reaplica só os campos do corpo, com no máximo 3 gravações tentadas. Se a 3ª também conflitar → 409 "O cliente mudou enquanto era salvo. Tente de novo.". A tela envia só os campos que mudaram desde a abertura do formulário. Se o cliente sumiu → 404. A `updated_at` nova é sempre maior que a anterior.
13. Cliente inexistente ou de outra loja → 404 "Cliente não encontrado.".
14. Só no `PATCH`: conta pausada → 402 "Conta pausada no momento. Fale com o suporte para reativar."; origem diferente → 403 "Origem não permitida.". O `GET` funciona em conta pausada.
15. Limite por IP: 120 leituras e 60 edições por minuto, com 429 "Muitas requisições. Aguarde um momento." na leitura e "Muitas atualizações em sequência. Aguarde um momento." na edição.

## Comportamentos: busca e telas
16. `searchCustomers`: consulta vazia devolve todos. Senão, acha o texto em qualquer parte do nome, sem acento e sem diferença de maiúsculas, ou os dígitos (3 ou mais) em qualquer parte do telefone. A ordem de entrada fica.
17. `CustomerNameField`: a partir de 2 letras, mostra até 5 sugestões (nome e telefone). Um toque preenche o nome e o WhatsApp. Funciona com teclado (setas, Enter, Esc) e com os papéis ARIA de `combobox` e `listbox`. Digitar um nome novo continua igual a hoje. Escolher um cliente sem WhatsApp mantém o número já digitado. Depois do Esc, a seta para baixo reabre a lista. Falha ao ler clientes não bloqueia o formulário.
18. `/clientes`: a busca, a lista (nome, WhatsApp, número de OS), 10 por página como em `/app`. Ao abrir um cliente: a observação, o botão "Editar", o histórico (número, item, status, valor, data, com atalho para a OS) e o botão "Nova OS". Enquanto as OS carregam, a tela não mostra "0 OS". Se `ordersIncomplete` for verdadeiro, mostra o mesmo aviso de `/app`.
19. "Nova OS" abre `/nova?cliente=<id>` com o nome e o WhatsApp preenchidos. O nome e o telefone nunca vão para a URL. Sem cadastro disponível (modo local ou conta não carregada), o formulário abre vazio. Trocar ou tirar o `cliente` da URL abre um formulário novo. `/nova` lê os clientes uma vez só por visita.
20. Lista vazia mostra "Seus clientes aparecem aqui quando você cria a primeira OS.".
21. O histórico e o número de OS saem de `orders` do contexto, por `customerId`.
22. A conta demo recriada ou excluída apaga também os clientes da loja demo.
23. O backup do `/admin` inclui a tabela `customers` e `counts.customers`; a versão do arquivo passa a 3.
24. Em `ensureSchema`, as migrações `ALTER TABLE ... ADD COLUMN` ignoram só o erro de coluna já existente ("duplicate column name"). Outro erro, como falha de rede, sobe, e a próxima chamada tenta de novo. Uma função única aplica a regra a todas as colunas.
25. `fetchAllOrders` (tarefa 2) ganha testes: falha e `fetch` rejeitado na segunda página devolvem as ordens já lidas e `incomplete: true`.

## Nunca
- N1. A loja A nunca lê, edita nem recebe sugestão de cliente da loja B. O mesmo telefone em duas lojas dá dois clientes.
- N2. O telefone nunca aparece em texto na tabela `customers`, no log nem na URL.
- N3. Nunca há dois clientes com a mesma chave na mesma loja.
- N4. A rota pública `/api/os/[code]` nunca devolve `customerId`, com o registro vindo do cache ou do banco. `toPublicRecord` o remove.
- N5. Editar o cliente nunca altera uma OS.

## Corridas em par
- Duas OS novas com o mesmo telefone ao mesmo tempo: um cliente só, e as duas ligadas a ele (`INSERT ... ON CONFLICT DO NOTHING` e nova leitura).
- Criar OS × primeira listagem (item 9): nenhum cliente repetido.
- Editar o telefone × criar OS com o telefone antigo: a OS nova fica sempre com o cliente do telefone que ela traz, nunca com o cliente que mudou de telefone. Nunca há erro nem chave repetida.
- Duas edições seguidas da mesma OS, ou edição × aprovação: a OS nunca fica com o cliente do contato antigo. Ela fica com o certo ou nula até a próxima listagem.
- Editar o cadastro × ligação de OS: nenhum campo salvo pela loja se perde.
- Aceito: se outra gravação entrar entre a edição do telefone da OS e a ligação, pode sobrar um cliente sem OS, com a observação dele. A OS fica com o cliente certo.
- Duas edições para o mesmo telefone: uma grava, a outra recebe 409.

## Testes
Rotas reais com o banco temporário de `tests/support/`. Inclua um teste de `ensureSchema` sobre um banco com `service_orders` no formato antigo, sem `customer_id` nem `delivered_at`. Itens 17 a 21 são de tela: o revisor lê.

## Não mexer
O bloqueio do link (tarefa 3), a assinatura do selo, `docs/`, `package.json`.
