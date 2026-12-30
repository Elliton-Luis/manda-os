# Contrato Comportamental — mandaOS (Core & Segurança)

Este documento define o **contrato público** (assinaturas, tipos de retorno, invariantes de negócio e casos de borda esperados) das partes essenciais do mini SaaS **mandaOS**.

Os testes devem ser escritos **exclusivamente** a partir deste contrato (e dos tipos em `src/types/os.ts`), tratando cada módulo como caixa-preta.

---

## 1. Cálculos Financeiros, Formatação e WhatsApp (`@/lib/format`)

### Funções e tipos de retorno
- `formatCurrency(value: number): string`
  - Formata valores monetários em Real brasileiro (`BRL`, locale `pt-BR`), ex.: contendo `R$` e separador decimal `,`. Valores `0` ou inválidos devem formatar como zero em BRL.
- `formatDate(isoDate?: string): string`
  - Sem data (`undefined` ou `""`): retorna `"—"`.
  - Data ISO válida: retorna data formatada em `pt-BR` (`dd/mm/aaaa`).
  - String inválida (não parseável como data): retorna a própria string recebida.
- `formatDateTime(isoDate?: string): string`
  - Sem data (`undefined` ou `""`): retorna `"—"`.
  - Data ISO válida: retorna data e hora formatadas em `pt-BR`.
  - String inválida: retorna a própria string recebida.
- `calculateSubtotal(order: Pick<ServiceOrder, "items">): number`
  - Soma `quantity * unitPrice` de todos os itens. Lista vazia retorna `0`.
- `calculateTotal(order: Pick<ServiceOrder, "items" | "discount" | "paymentMethod" | "cardFeePercent">): number`
  - Base = `max(0, subtotal - discount)` (nunca negativo, mesmo se `discount > subtotal`).
  - Se `paymentMethod === "Cartão de Crédito"` e `cardFeePercent > 0`, aplica acréscimo percentual sobre a base: `base * (1 + cardFeePercent / 100)`.
  - Para qualquer outro meio de pagamento (ex.: `"PIX"`, `"Dinheiro"`, `undefined`), **não** aplica taxa de cartão, mesmo que `cardFeePercent` esteja preenchido.
- `calculateCardFeeAmount(order: Pick<ServiceOrder, "items" | "discount" | "paymentMethod" | "cardFeePercent">): number`
  - Retorna apenas o valor da taxa de cartão em reais (`total - base` quando `Cartão de Crédito` com taxa `> 0`), ou `0` nos demais casos.
  - Invariante: `calculateTotal(order) === max(0, calculateSubtotal(order) - discount) + calculateCardFeeAmount(order)`.
- `calculateInstallmentValue(order: Pick<ServiceOrder, "items" | "discount" | "paymentMethod" | "cardFeePercent" | "installments">): number`
  - Divide `calculateTotal(order)` por `installments` (mínimo `1` parcela; valores `<= 0` ou `undefined` devem ser tratados como `1`).
- `sanitizePhone(phone: string): string`
  - Remove caracteres não numéricos. String sem dígitos retorna `""`.
  - Para números brasileiros sem DDI (`10` ou `11` dígitos), prefixa `"55"`.
  - Se já começar com `"55"` e tiver `>= 12` dígitos, mantém sem duplicar o `"55"`.
- `formatPhoneInput(value: string): string`
  - Formata dígitos brasileiros progressivamente até 11 dígitos: `(DD) XXXX-XXXX` (fixo, 10 dígitos) ou `(DD) XXXXX-XXXX` (celular, 11 dígitos). Ignora caracteres não numéricos e limita a 11 dígitos.
- `formatOrderNumber(num: number): string`
  - Formata com `#` e zero-padding de 4 dígitos para números menores que 10000 (ex.: `1` -> `"#0001"`, `1005` -> `"#1005"`).
- `buildWhatsAppMessage(order: ServiceOrder, shop: ShopProfile, publicUrl?: string): string`
  - Deve incluir o primeiro nome do cliente, o número da OS formatado (`#XXXX`), o nome da loja, o título do item, o valor total formatado e o rótulo de status.
  - Se `order.paid === true`, deve indicar que está pago.
  - Se `paymentMethod === "Cartão de Crédito"` e `installments > 1`, deve mencionar o parcelamento (`Nx de ...`).
  - Se `publicUrl` for fornecida, deve incluí-la na mensagem.
- `buildWhatsAppUrl(order: ServiceOrder, shop: ShopProfile, publicUrl?: string): string`
  - Retorna URL `https://wa.me/...` válida com parâmetro `text` URL-encoded.
  - Se o telefone tiver dígitos válidos, inclui o telefone sanitizado no caminho (`https://wa.me/55...`). Caso contrário, usa `https://wa.me/?text=...`.

---

## 2. Selo de Garantia Criptográfico (`@/lib/warranty`)

### Funções e tipos de retorno
- `computeWarrantyExpiration(issuedAtIso: string, warrantyDays: number): string | undefined`
  - Se `warrantyDays <= 0` ou data inválida: retorna `undefined`.
  - Se válidos: retorna string ISO correspondente a `issuedAtIso` somado de `warrantyDays` dias.
- `createWarrantySeal(order: Omit<ServiceOrder, "ownerToken" | "warrantySeal">, shop: Pick<ShopProfile, "name" | "document">, existingIssuedAt?: string): WarrantySeal`
  - Retorna `{ authCode, signature, issuedAt, expiresAt }`.
  - `authCode` deve seguir o formato `MND-XXXX-XXXX-XXXX` (hex maiúsculo).
  - `signature` deve ser string hexadecimal não vazia.
  - `issuedAt` usa `existingIssuedAt` se fornecido; caso contrário usa `order.createdAt` (ou timestamp atual).
- `verifyWarrantySeal(order: Omit<ServiceOrder, "ownerToken">, shop: Pick<ShopProfile, "name" | "document">): boolean`
  - Retorna `true` para uma OS com selo gerado por `createWarrantySeal` usando os mesmos dados.
  - Deve retornar `false` (rejeitar) se:
    - `warrantySeal` estiver ausente ou com campos vazios (`signature`, `authCode`, `issuedAt`).
    - Qualquer dado crítico for adulterado após a emissão: `customerName`, `itemTitle`, `items` (descrição, quantidade, preço), `discount`, `warrantyDays`, `number`, `warrantySeal.shopName`, `warrantySeal.shopDocument`.
    - A `signature` ou o `authCode` forem alterados (mesmo 1 caractere).
    - `issuedAt` ou `expiresAt` forem alterados.
  - O selo guarda o nome e o documento da loja na emissão: mudar a loja atual mantém o selo válido.
  - Selo antigo, sem `shopName` e `shopDocument`, só é válido com a loja da emissão.

---

## 3. Criptografia de Dados Pessoais / PII (`@/lib/crypto`)

### Funções e tipos de retorno
- `encryptPii(plaintext?: string | null): string`
  - Entrada vazia, `null` ou `undefined`: retorna `""`.
  - Entrada não vazia: retorna string cifrada (não igual ao texto puro) com prefixo de versão (`enc:v2:...`).
  - Criptografar o mesmo texto duas vezes deve produzir saídas diferentes (IV aleatório / não determinístico).
- `decryptPii(value?: string | null): string`
  - Entrada vazia, `null` ou `undefined`: retorna `""`.
  - Roundtrip: `decryptPii(encryptPii(texto)) === texto` (incluindo acentos, emojis e caracteres especiais).
  - Texto puro legado (sem prefixo `enc:v1:` / `enc:v2:`): retorna o próprio texto para retrocompatibilidade.
  - Payload cifrado corrompido, truncado ou com tag de autenticação adulterada: retorna `""` sem lançar exceção.

---

## 4. Segurança de Mídia, Payload e Origem (`@/lib/security`)

### Funções e tipos de retorno
- `sanitizeMediaUrl(val: unknown, shopId?: string, maxDataUrlLength?: number): string | null`
  - Entradas não-string ou vazias: retorna `null`.
  - `data:` URLs:
    - Aceita apenas `data:image/webp;base64,...`, `data:image/jpeg;base64,...`, `data:image/png;base64,...` dentro de `maxDataUrlLength`.
    - **Rejeita** `data:image/svg+xml`, `data:text/html`, `javascript:`, ou data URLs acima do limite de tamanho.
  - URLs externas:
    - Rejeita URLs arbitrárias (`https://evil.com/x.png`, `http://...`) que não pertençam ao bucket `R2_PUBLIC_URL` configurado.
    - Quando `R2_PUBLIC_URL` está configurado, aceita apenas chaves no padrão `shops/<uuid>/(photo|logo)/<uuid>.(webp|jpg|png)`, rejeitando path traversal (`..`), querystring (`?`) ou fragmento (`#`), e exigindo correspondência com `shopId` quando informado.
- `sanitizePhotosArray(raw: unknown, shopId?: string): string[]`
  - Se `raw` não for array: retorna `[]`.
  - Filtra itens inválidos via `sanitizeMediaUrl` e limita o resultado a no máximo 5 URLs válidas.
- `detectImageFormat(buffer: Buffer): { mime: string; ext: string } | null`
  - Identifica **pelos magic bytes** (não por extensão):
    - PNG (`image/png`, `png`)
    - JPEG (`image/jpeg`, `jpg`)
    - WebP (`image/webp`, `webp`)
  - Retorna `null` para buffers pequenos (`< 12` bytes), texto/HTML/SVG disfarçados ou formatos não suportados (GIF, PDF, etc.).
- `readJsonWithLimit<T>(request: Request, maxBytes: number): Promise<{ data?: T; errorResponse?: Response }>`
  - JSON válido dentro de `maxBytes`: retorna `{ data }`.
  - JSON inválido: retorna `{ errorResponse }` com status `400`.
  - Corpo maior que `maxBytes` (por `Content-Length` ou tamanho real em bytes UTF-8): retorna `{ errorResponse }` com status `413`.
- `isSameOriginRequest(request: Request): boolean`
  - Sem cabeçalho `origin`: retorna `true`.
  - Com `origin` igual ao `host` (ou `x-forwarded-host`): retorna `true` (case-insensitive).
  - Com `origin` diferente do `host`, ou `origin` inválido, ou `host` ausente: retorna `false`.
- `resolveSafeBaseOrigin(request: Request): string`
  - Retorna uma origem `http://...` ou `https://...` válida.
  - Deve rejeitar cabeçalhos `host` / `x-forwarded-host` maliciosos (ex.: com `/`, `@`, espaços ou caracteres inválidos — proteção contra Host Header Injection).
  - Quando `NEXT_PUBLIC_APP_URL` estiver configurada com URL válida, deve priorizá-la.

---

## 5. Tokens, Compartilhamento Público e Rate Limit (`@/lib/kv`)

### Funções e tipos de retorno
- `generateSecureCode(length?: number): string`
  - Gera código alfanumérico URL-safe com o tamanho solicitado (padrão 12) e sem caracteres ambíguos/inválidos. Chamadas consecutivas devem gerar códigos distintos.
- `generateOwnerToken(): string`
  - Gera token secreto não vazio e distinto a cada chamada.
- `hashToken(token: string): string`
  - Determinístico para o mesmo token; retorna hash hexadecimal (64 chars SHA-256); tokens diferentes geram hashes diferentes.
- `timingSafeSecretCompare(aStr: string, bStr: string): boolean`
  - `true` somente quando as strings são idênticas; `false` para comprimentos diferentes ou strings vazias/distintas.
- `verifyOwnerToken(providedToken: string | undefined, storedTokenHash: string): boolean`
  - `true` quando `hashToken(providedToken) === storedTokenHash`; `false` quando ausente, vazio ou incorreto.
- `maskPhoneForPublic(phone?: string): string`
  - Sem telefone: retorna `""`.
  - Telefone válido: mascara dígitos intermediários (ex.: contendo `••••`) preservando apenas DDD e últimos 4 dígitos para privacidade na visualização pública.
- `toPublicRecord(record: StoredShareRecord): PublicShareRecord`
  - **Nunca** deve expor `ownerTokenHash` no objeto retornado.
  - Deve mascarar `order.customerPhone` (sem os dígitos do meio) e remover `order.customerId`.
  - Deve manter `order.technicalNotes` com o valor exato: o cliente vê a observação técnica na nota pública, depois de digitar os 4 últimos números do WhatsApp (decisão do dono, 2026-12-30).
- `checkRateLimit(key: string, maxRequests: number, windowSeconds: number): Promise<boolean>`
  - Dentro do limite (`<= maxRequests` na janela): retorna `true`.
  - Ao exceder `maxRequests` para a mesma `key`: retorna `false`.
  - Chaves distintas têm contadores independentes.

---

## 6. Autenticação 2FA TOTP do Admin (`@/lib/totp`)

### Funções e tipos de retorno
- `isTotpConfigured(): boolean`
  - `true` quando `ADMIN_TOTP_SECRET` está definido (não vazio) no ambiente; `false` caso contrário.
- `verifyAdminTotp(code: string): Promise<boolean>`
  - Se `ADMIN_TOTP_SECRET` não estiver configurado: retorna `false`.
  - Aceita código TOTP de 6 dígitos válido (RFC 6238, SHA-1, passo de 30s, Base32) para o instante atual (tolerando espaços na entrada, ex.: `"123 456"`).
  - Rejeita códigos vazios, com menos/mais de 6 dígitos, não numéricos ou incorretos (`false`).
  - Aceita cada código uma única vez: a repetição do mesmo código retorna `false`.

---

## 7. Assistente de Ajuda (`@/lib/assistant-kb`)

### Funções e tipos de retorno
- `findBestNodeForQuery(query: string): AssistantNode`
  - Sempre retorna um `AssistantNode` válido (`id`, `title`, `answer`, `options`).
  - Consultas com palavras-chave conhecidas (ex.: `"whatsapp"`, `"garantia"`, `"foto"`, `"logo"`, `"pix"`, `"orcamento"`) devem retornar um nó relevante (não apenas fallback genérico), com acentuação opcional/case-insensitive.
  - Consulta sem correspondência (ex.: `"xyzqwerty123"`) deve retornar um nó fallback amigável com opções de navegação.
