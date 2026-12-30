# Tarefa 3: a nota pede os 4 últimos números do WhatsApp

## Objetivo e porquê
Pedido do usuário em 2026-12-29: "qualquer pessoa com o link acessa a nota". Quem recebe um link encaminhado vê os dados do cliente e pode aprovar o orçamento.

## Decisões do usuário
- A nota completa abre só com os 4 últimos números do WhatsApp do cliente. O aparelho fica liberado por 30 dias.
- O WhatsApp é obrigatório para **enviar o link**, mas não para criar a OS. OS sem telefone mostra só o resumo.
- Limite aceito: quem conhece o telefone do cliente entra.
- Quem recebe o link pode gastar as tentativas e travar a nota por até 24 horas para quem ainda não a abriu. A loja libera a nota ao salvar a OS. Como a edição sem mudança não chama o servidor, `OrderForm` passa a enviar `{}` nesse caso, e a rota aceita.

## Reaproveitar
`checkRateLimit`, `getClientIp`, `hashToken`, `timingSafeSecretCompare`, `maskPhoneForPublic`, `toPublicRecord` (`src/lib/kv.ts`); `isSameOriginRequest`, `readJsonWithLimit` (`src/lib/security.ts`); o padrão de chave HKDF de `src/lib/auth.ts` (exporte `getAuthSigningSeed`, não copie).

## Onde cada peça vai
- `src/lib/note-access.ts` (novo, servidor): a prova de acesso (assinar, conferir, gravar e ler o cookie).
- `src/lib/kv.ts`: `toLockedRecord(record)`, `clearRateLimit(bucket)` e `getPhoneLastDigits(phone): string | null` (fica aqui para não criar importação circular com `auth.ts`).
- `src/lib/shared-order-store.ts` (novo): `loadSharedOrder(code)`, que junta a leitura do cache e do banco, hoje dentro da rota `os/[code]`.
- `src/app/api/os/[code]/access/route.ts` (novo): o desbloqueio.
- `src/lib/share.ts`: `unlockSharedOrder(code, phoneLastDigits)`; `fetchSharedOrder` e `approveSharedOrder` passam a devolver o registro bloqueado ou aberto. `unlockSharedOrder` e `approveSharedOrder` lançam `Error` com o campo `error` da resposta; sem ele, "Não foi possível abrir a nota." ou "Não foi possível aprovar o orçamento.". Falha de rede lança "Sem conexão. Verifique a internet e tente novamente.". `fetchSharedOrder` continua a devolver `null` na falha.
- `src/components/NoteUnlockForm.tsx` (novo): o formulário dos 4 números, usado em `os/[id]` e `verificar/[code]`.
- `src/lib/format.ts`: `canSendOrderLink(order): boolean`.

## Comportamentos: resposta pública
1. `GET /api/os/[code]` sem prova de acesso válida → 200 com **exatamente** estes campos:
   ```
   { locked: true, canUnlock: boolean,
     order: { number, status, warrantyDays, deliveredAt?, warrantySeal?: { authCode, issuedAt, shopName?, shopDocument? } },
     shop: { name, phone, document, logoUrl? }, verified, updatedAt }
   ```
   Campo com `?` fica ausente só quando é `undefined`; `shopDocument: ""` do selo é mantido. O telefone é o da loja, que já é público.
2. `canUnlock` é `false` quando o telefone do cliente tem menos de 4 dígitos ou está vazio.
3. `GET` com prova válida → 200 com a resposta de hoje e `locked: false`.
4. Todas as respostas de `GET`, `PATCH` e do desbloqueio, inclusive as de erro, levam `Cache-Control: no-store`.

## Comportamentos: desbloqueio
Ordem das checagens: origem (403) → limite por IP (429) → código (400) → corpo (400) → OS inexistente (404) → OS sem telefone (409) → limite de 15 minutos → limite de 24 horas → comparação. O que para antes dos limites por código não conta neles. O limite de 24 horas só conta quando o de 15 minutos deixou passar. O limite por IP conta todo pedido de mesma origem.
5. `POST /api/os/[code]/access` com `{ "phoneLastDigits": "1234" }` certo → 200 com o registro aberto do item 3 e o cookie da prova.
6. O cookie se chama `mandaos_note_<código minúsculo>`: `HttpOnly`, `SameSite=Lax`, `Path=/api/os`, `Max-Age=2592000`, `Secure` em produção.
7. O valor é `<expiração em ms>.<assinatura>`. A assinatura é HMAC-SHA256 (chave HKDF com o rótulo `mandaos:note-access:v1`) do código minúsculo, da expiração e dos 4 números. O cookie **não** contém os números.
8. A prova não vale quando: expirou; a assinatura não confere; é de outro código; ou o telefone da OS mudou de final depois.
9. Números errados → 403 "Números incorretos. Confira os 4 últimos números do WhatsApp.".
10. `phoneLastDigits` que não seja texto com exatamente 4 dígitos → 400 "Digite os 4 últimos números do WhatsApp." e não conta como tentativa.
11. OS sem telefone → 409 "Esta nota não tem WhatsApp cadastrado. Fale com a loja.".
12. Código inválido → 400 "Código inválido."; código inexistente → 404 "Ordem não encontrada."; origem diferente → 403 "Origem não permitida.".
13. Tentativas por código **minúsculo** (`ABCD` e `abcd` dividem a contagem): 5 a cada 15 minutos. A contagem sobe **antes** da comparação. O acerto zera essa contagem, no Redis e na memória. Se zerar falhar, a resposta continua 200. A 6ª tentativa → 429 "Muitas tentativas. Aguarde 15 minutos.", mesmo com os números certos.
14. Além disso, 20 tentativas por código minúsculo a cada 24 horas, com os acertos incluídos; o acerto **não** zera. A 21ª → 429 "Muitas tentativas. Tente novamente amanhã.".
15. Além disso, 30 pedidos por IP por minuto, com a mensagem 429 atual das rotas.
16. O bloqueio por tentativas não afeta quem já tem prova válida. `PATCH /api/orders/[id]` da loja, com sucesso, zera as duas contagens do código (decisão do usuário, 2026-12-29). Se zerar falhar, a edição responde 200 mesmo assim. Uma edição recusada (401, 402, 404) não zera nada.

## Comportamentos: aprovação
17. `PATCH /api/os/[code]` sem prova válida → 401 "Confirme os 4 últimos números do WhatsApp para aprovar.", e o status no banco não muda. A checagem vem depois do 404 e antes do 409. OS sem telefone recebe o 409 do item 11. A aprovação confere a prova com o telefone lido do **banco**, não do cache.
18. Com prova válida, segue como hoje e devolve o registro aberto.

## Comportamentos: telas
19. `os/[id]` bloqueada mostra a loja, o número, o status com a barra de progresso e o `NoteUnlockForm`. A página continua a atualizar o status sozinha e não apaga o que o cliente digita.
20. `NoteUnlockForm`: um campo de 4 dígitos com `inputMode="numeric"`, `autoComplete="off"`, `label` e o botão "Abrir nota". O erro aparece em `role="alert"`.
21. Com `canUnlock: false`, a tela mostra "Para ver a nota completa, fale com a loja." e o botão do WhatsApp da loja, sem o formulário.
22. `verificar/[code]` bloqueada mostra a autenticidade, a loja, o número da OS, o código do selo e a garantia. O nome, o item, o responsável e o total aparecem só depois do desbloqueio, pelo mesmo formulário.
23. Se a aprovação falhar, a tela mostra a mensagem do servidor em `role="alert"`.
24. `canSendOrderLink` é `true` quando o telefone do cliente tem 10 dígitos ou mais.
25. Sem isso, os botões "WhatsApp", "Enviar agora" e "Copiar link" (em `os/[id]` e na lista `/app`) não enviam nem copiam: mostram "Cadastre o WhatsApp do cliente para enviar o link." com um atalho para editar a OS. "Ver texto WhatsApp" mostra a mensagem sem o link.
26. `buildWhatsAppMessage` com link acrescenta, na linha depois do link: "Para abrir, digite os 4 últimos números do seu WhatsApp.".
27. Em `src/lib/assistant-kb.ts`, as respostas `garantia_como`, `garantia_verificar`, `whatsapp_aprovar`, `permissoes_quem` e `permissoes_seguranca` explicam os 4 números e não prometem nome, item ou valor antes deles.
28. A loja vê a própria OS em `os/[id]` sem digitar nada (em `verificar/[code]` ela vê a página como o público), e a tela dela ainda percebe a aprovação feita pelo cliente.

## Comportamentos: correções da revisão de segurança
29. Com o banco, as contagens dos itens 13 e 14 ficam na tabela `note_access_attempts` (`bucket` chave, `count`, `expires_at`), em `src/lib/note-attempts.ts` (novo). Um único `INSERT ... ON CONFLICT DO UPDATE ... RETURNING count` conta e reinicia a janela vencida. A janela começa na primeira tentativa. O mesmo `db.batch` apaga as linhas vencidas. Redis e memória não participam. Sem o banco, vale a regra atual (Redis ou memória).
30. Se a contagem no banco falhar, o desbloqueio responde 500 "Erro ao abrir a nota." e não compara os números. Se zerar falhar, vale o que os itens 13 e 16 dizem.
31. `PATCH /api/os/[code]` aceita `updatedAt` no corpo: a versão que o cliente viu. Se vier e for diferente da `updated_at` do banco → 409 "A nota mudou. Confira os valores e aprove de novo.", sem gravar. Sem o campo, segue como hoje (páginas abertas antes desta versão). A checagem vem depois da checagem do status.
32. O `UPDATE` da aprovação só vale se `updated_at` ainda for o valor lido (`AND updated_at = ?`). Se não for, a resposta é o 409 do item 31, ou o 409 atual quando o status já não é `orcamento`.
33. `approveSharedOrder(code, updatedAt)` envia a versão da tela. Depois do 409, a tela lê a nota de novo, mostra os valores novos e mantém a mensagem.
34. `PATCH /api/orders/[id]` da loja grava só se `updated_at` ainda for o valor lido. Se outra gravação entrou no meio, a rota lê a OS de novo e reaplica **só os campos do corpo**, com no máximo 3 gravações tentadas no total. Se a 3ª também conflitar, responde 409 "A OS mudou enquanto era salva. Tente de novo.". As fotos, o cache e a limpeza do R2 só mudam depois da gravação aceita. A nova `updated_at` é sempre diferente da anterior (se cair no mesmo milissegundo, soma 1). `deliveredAt` usa a hora real do servidor, sem essa soma.
35. Falha do banco na leitura da nota responde 500 com a mensagem atual de cada rota ("Erro ao carregar a ordem de serviço.", "Erro ao aprovar orçamento." ou "Erro ao abrir a nota."). O 404 vale só para a OS que não existe.

## Nunca
- N1. A resposta bloqueada nunca traz nome do cliente, telefone (nem com máscara), item, detalhes, defeito, observação, responsável, itens, valores, pagamento, fotos, `id` interno nem a `signature` completa do selo.
- N2. As mensagens de erro nunca dizem quais números faltam nem quantas tentativas restam.
- N3. A prova da nota A nunca abre a nota B.
- N4. Os 4 números nunca vão para o log nem para a URL.

## Corridas em par
- Duas tentativas ao mesmo tempo: cada uma conta uma vez, porque a contagem sobe antes da comparação.
- A loja edita × o cliente aprova: a aprovação nunca se perde, salvo se o corpo da edição trouxer `status`. O cliente nunca aprova valores diferentes dos que viu.
- A loja muda o telefone × o cliente está com a nota aberta: a leitura volta bloqueada em até 60 segundos (validade do cache). A aprovação é recusada na hora.

## Testes
Rotas reais com o banco temporário e o contador em memória. O dublê de `next/headers` guarda os cookies. O teste de `NODE_ENV=production` define valores falsos para `AUTH_SIGNING_SECRET`, `WARRANTY_SIGNING_SECRET` e `DATA_ENCRYPTION_KEY`. Inclua um teste que troca maiúsculas e minúsculas do código entre as tentativas. Itens 19 a 23, 25, 27 e 28 são de tela: o revisor lê.

## Não mexer
Clientes (tarefa 4), `docs/`, `package.json`.
