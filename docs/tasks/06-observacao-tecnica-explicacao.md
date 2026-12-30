# 06. Observação técnica visível ao cliente: explicação

**Decisão do dono, 2026-12-30:** o cliente vê a observação técnica (`technicalNotes`) na nota, depois de digitar os 4 últimos números do WhatsApp. A alternativa descartada foi mostrar o campo só para a loja.

## O que mudou
- `tests/kv.test.ts`: o teste antigo esperava o campo escondido e estava como `todo`. O teste novo exige o campo com o valor gravado.
- `tests/CONTRACT.md`: a linha que aguardava a decisão agora traz a decisão.
- O código do site não mudou, porque já mostrava o campo.

```ts
it("toPublicRecord keeps technicalNotes for the customer", () => {
  const pub = toPublicRecord(stored);   // monta a versão da OS que o cliente recebe
  // exige o texto igual ao gravado; se o campo sumir ou mudar, o teste falha
  assert.equal(pub.order.technicalNotes, "Placa-mãe com curto interno - uso interno");
});
```

## Abre brecha?
Não. A nota continua a pedir os 4 números antes de mostrar o texto. A loja precisa lembrar que o cliente lê esse campo.

## Provas
- Sem o campo em `toPublicRecord`, o teste novo falha.
- `npm run test:contract`: 58 de 58 testes passam.
- `vitest run --testTimeout=30000`: 366 de 366 testes passam.

## Sobra algo solto?
Com o limite padrão de 5 s, de 1 a 3 testes de `tests/app/note-attempts.test.ts` passaram do tempo na suíte inteira. O arquivo passa sozinho (29 de 29). O limite padrão não mudou nesta task.
