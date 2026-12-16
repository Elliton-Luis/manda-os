export interface AssistantOption {
  id: string;
  label: string;
}

export interface AssistantActionLink {
  label: string;
  href: string;
}

export interface AssistantNode {
  id: string;
  title: string;
  answer: string;
  keywords?: string[];
  options: AssistantOption[];
  actionLink?: AssistantActionLink;
}

export const ROOT_OPTIONS: AssistantOption[] = [
  { id: "cat_os", label: "Ordens e orçamentos" },
  { id: "cat_whatsapp", label: "WhatsApp, link e PDF" },
  { id: "cat_equipe", label: "Equipe e responsáveis" },
  { id: "cat_garantia", label: "Garantia e QR Code" },
  { id: "cat_midia", label: "Logo e fotos 720p" },
  { id: "cat_permissoes", label: "Quem pode fazer o quê" },
];

export const ASSISTANT_NODES: Record<string, AssistantNode> = {
  root: {
    id: "root",
    title: "Início",
    answer:
      "Olá! Sou o assistente do mandaOS. Escolha um assunto abaixo ou digite sua dúvida:",
    options: ROOT_OPTIONS,
  },

  // 1. Ordens e orçamentos
  cat_os: {
    id: "cat_os",
    title: "Ordens e orçamentos",
    answer: "Sobre ordens de serviço e orçamentos, o que você quer saber?",
    keywords: ["ordem", "os", "orcamento", "orçamento", "criar", "status"],
    options: [
      { id: "os_criar", label: "Como criar um orçamento / OS" },
      { id: "os_avancar", label: "Como avançar status (Pronta / Entregue)" },
      { id: "os_editar", label: "Como editar ou excluir uma OS" },
      { id: "os_valores", label: "Vários itens, desconto e pago" },
      { id: "root", label: "← Menu principal" },
    ],
  },
  os_criar: {
    id: "os_criar",
    title: "Criar orçamento / OS",
    answer:
      "1. Clique em **+ Nova OS** no topo.\n2. Preencha só o essencial: cliente, WhatsApp, item/serviço, descrição e valor.\n3. Se precisar de prazo, garantia, desconto ou observação técnica, abra **Mais opções**.\n4. Ao salvar, a nota já nasce pronta para enviar no WhatsApp.",
    keywords: ["nova os", "criar", "cadastrar", "fazer orçamento", "abrir os"],
    actionLink: { label: "Criar nova OS agora", href: "/nova" },
    options: [
      { id: "os_valores", label: "Como adicionar vários itens e desconto" },
      { id: "whatsapp_enviar", label: "Como mandar no WhatsApp" },
      { id: "cat_os", label: "← Voltar para Ordens" },
      { id: "root", label: "Menu principal" },
    ],
  },
  os_avancar: {
    id: "os_avancar",
    title: "Avançar status da OS",
    answer:
      "Abra a OS clicando no card dela no painel. Logo abaixo da barra de progresso aparecem os botões de 1 clique:\n• **Orçamento** → *Aprovar orçamento*\n• **Aprovada** → *Iniciar serviço* ou *Marcar pronta*\n• **Em andamento** → *Marcar pronta*\n• **Pronta** → *Marcar entregue*\n\nSe quiser voltar um status ou cancelar, use o botão **•••** no topo da OS.",
    keywords: ["status", "pronta", "entregue", "aprovada", "iniciar", "avancar", "avançar"],
    options: [
      { id: "whatsapp_tempo_real", label: "O cliente vê a mudança sem dar F5?" },
      { id: "os_editar", label: "Como editar uma OS" },
      { id: "cat_os", label: "← Voltar para Ordens" },
      { id: "root", label: "Menu principal" },
    ],
  },
  os_editar: {
    id: "os_editar",
    title: "Editar ou excluir OS",
    answer:
      "Você pode clicar no **ícone de lápis** ao lado do nome do cliente direto na lista principal, ou no botão **Editar** ao lado do nome dentro do comprovante.\n\nPara excluir uma OS, entre em **Editar** e clique em **Excluir** no canto superior direito.",
    keywords: ["editar", "alterar", "corrigir", "excluir", "apagar", "deletar"],
    options: [
      { id: "os_avancar", label: "Como mudar o status" },
      { id: "cat_os", label: "← Voltar para Ordens" },
      { id: "root", label: "Menu principal" },
    ],
  },
  os_valores: {
    id: "os_valores",
    title: "Itens, desconto e pagamento",
    answer:
      "No formulário da OS, clique em **+ Adicionar item** para listar peças e mão de obra separados — o total soma sozinho e sai detalhado em tabela no PDF.\n\nPara dar **desconto** ou marcar como **Já foi pago** (PIX, cartão, dinheiro), abra **Mais opções** no formulário ou use o menu **•••** dentro do comprovante.",
    keywords: ["valor", "preco", "preço", "desconto", "pago", "pix", "itens", "peças"],
    options: [
      { id: "whatsapp_pdf", label: "Como sai no PDF impresso" },
      { id: "cat_os", label: "← Voltar para Ordens" },
      { id: "root", label: "Menu principal" },
    ],
  },

  // 2. WhatsApp, link e PDF
  cat_whatsapp: {
    id: "cat_whatsapp",
    title: "WhatsApp, link e PDF",
    answer: "Veja como funciona o envio para o cliente:",
    keywords: ["whatsapp", "zap", "link", "pdf", "imprimir", "enviar"],
    options: [
      { id: "whatsapp_enviar", label: "Como enviar a OS no WhatsApp" },
      { id: "whatsapp_tempo_real", label: "A nota atualiza sozinha pro cliente?" },
      { id: "whatsapp_pdf", label: "Como gerar PDF / imprimir em A4" },
      { id: "whatsapp_aprovar", label: "Como o cliente aprova o orçamento" },
      { id: "root", label: "← Menu principal" },
    ],
  },
  whatsapp_enviar: {
    id: "whatsapp_enviar",
    title: "Enviar no WhatsApp",
    answer:
      "Clique no ícone do **WhatsApp** direto no card da OS ou no botão **WhatsApp** no topo do comprovante.\n\nO mandaOS já abre a conversa com o número do cliente preenchido e uma mensagem curta contendo nº da OS, item, valor, status e o link curto oficial.",
    keywords: ["mandar", "enviar whatsapp", "compartilhar", "mensagem"],
    options: [
      { id: "whatsapp_tempo_real", label: "Se eu mudar o status, o link atualiza?" },
      { id: "whatsapp_aprovar", label: "Como o cliente aprova pelo link" },
      { id: "cat_whatsapp", label: "← Voltar para WhatsApp e PDF" },
      { id: "root", label: "Menu principal" },
    ],
  },
  whatsapp_tempo_real: {
    id: "whatsapp_tempo_real",
    title: "Atualização automática",
    answer:
      "Sim! O mesmo link que você enviou no início continua valendo até o fim do serviço.\n\nMesmo que o cliente deixe a aba aberta no celular, a página **atualiza automaticamente a cada 15 segundos** e também na hora em que ele desbloqueia a tela ou volta para o navegador.",
    keywords: ["atualiza", "tempo real", "f5", "recarregar", "sozinha"],
    options: [
      { id: "os_avancar", label: "Como mudar o status da OS" },
      { id: "cat_whatsapp", label: "← Voltar para WhatsApp e PDF" },
      { id: "root", label: "Menu principal" },
    ],
  },
  whatsapp_pdf: {
    id: "whatsapp_pdf",
    title: "Gerar PDF / Imprimir",
    answer:
      "Abra qualquer OS e clique no botão **PDF** no topo. Na janela de impressão, escolha **Salvar como PDF** ou sua impressora.\n\nO documento é formatado automaticamente para ocupar **1 folha A4 inteira**, com sua logo, tabela de valores de cada item, termos de garantia e o **QR Code antifalsificação** no rodapé.",
    keywords: ["pdf", "imprimir", "impressora", "a4", "folha"],
    options: [
      { id: "garantia_como", label: "Como funciona o QR Code no PDF" },
      { id: "midia_logo", label: "Como colocar minha logo no PDF" },
      { id: "cat_whatsapp", label: "← Voltar para WhatsApp e PDF" },
      { id: "root", label: "Menu principal" },
    ],
  },
  whatsapp_aprovar: {
    id: "whatsapp_aprovar",
    title: "Aprovação do cliente",
    answer:
      "Quando a OS está com status **Orçamento**, aparece um botão **Aprovar orçamento** no link que o cliente recebe.\n\nAssim que ele toca em aprovar, o status muda no servidor para **Aprovada** e sincroniza automaticamente no seu painel.",
    keywords: ["aprovar", "aprovacao", "aprovação", "cliente aprova"],
    options: [
      { id: "permissoes_quem", label: "O cliente pode editar valores?" },
      { id: "cat_whatsapp", label: "← Voltar para WhatsApp e PDF" },
      { id: "root", label: "Menu principal" },
    ],
  },

  // 3. Equipe e responsáveis
  cat_equipe: {
    id: "cat_equipe",
    title: "Equipe e responsáveis",
    answer: "Veja como controlar quem fez cada serviço:",
    keywords: ["equipe", "responsavel", "responsável", "tecnico", "técnico", "funcionario", "trabalhador"],
    options: [
      { id: "equipe_cadastrar", label: "Como cadastrar responsáveis" },
      { id: "equipe_trocar", label: "Como trocar o responsável de uma OS" },
      { id: "equipe_filtrar", label: "Como ver tudo que cada pessoa fez" },
      { id: "root", label: "← Menu principal" },
    ],
  },
  equipe_cadastrar: {
    id: "equipe_cadastrar",
    title: "Cadastrar responsáveis",
    answer:
      "1. Clique no ícone de **Engrenagem (Configurações)** no topo.\n2. Na seção **Responsáveis pelo serviço**, digite o nome de cada técnico/funcionário e clique em **Adicionar**.\n3. Clique em **Salvar** no fim da página.\n\nSe houver apenas **1 pessoa cadastrada**, ela já entra automaticamente em toda OS nova!",
    keywords: ["cadastrar responsavel", "adicionar tecnico", "colocar responsavel"],
    actionLink: { label: "Abrir configurações da equipe", href: "/configuracoes" },
    options: [
      { id: "equipe_trocar", label: "Como trocar o responsável na OS" },
      { id: "equipe_filtrar", label: "Como filtrar por responsável" },
      { id: "cat_equipe", label: "← Voltar para Equipe" },
      { id: "root", label: "Menu principal" },
    ],
  },
  equipe_trocar: {
    id: "equipe_trocar",
    title: "Trocar responsável da OS",
    answer:
      "No formulário de **Nova OS** ou **Editar OS**, olhe a linha **Responsável** logo abaixo do total e clique em **Trocar**.\n\nVocê pode escolher qualquer pessoa da equipe em 1 clique ou digitar um nome avulso na hora.",
    keywords: ["trocar responsavel", "mudar tecnico", "quem fez"],
    options: [
      { id: "equipe_filtrar", label: "Como filtrar ordens por responsável" },
      { id: "cat_equipe", label: "← Voltar para Equipe" },
      { id: "root", label: "Menu principal" },
    ],
  },
  equipe_filtrar: {
    id: "equipe_filtrar",
    title: "Filtrar por responsável e data",
    answer:
      "No painel principal (**Ordens**), clique no botão **Filtros** ao lado da barra de busca.\n\nLá você pode combinar **Responsável**, **Período** (*Hoje, 7 dias, 30 dias* ou *De/Até*), **Nome do cliente** e **Ordenação** (*Mais recentes, Nome A→Z, Maior valor*).",
    keywords: ["filtrar", "filtro", "relatorio", "data", "periodo"],
    actionLink: { label: "Ir para o painel de Ordens", href: "/app" },
    options: [
      { id: "cat_equipe", label: "← Voltar para Equipe" },
      { id: "root", label: "Menu principal" },
    ],
  },

  // 4. Garantia e QR Code
  cat_garantia: {
    id: "cat_garantia",
    title: "Garantia e QR Code",
    answer: "Tudo sobre a nota de garantia não falsificável:",
    keywords: ["garantia", "qr", "qrcode", "selo", "autentica", "falsificar", "fraude"],
    options: [
      { id: "garantia_como", label: "Como funciona o selo antifalsificação" },
      { id: "garantia_verificar", label: "Como conferir uma garantia" },
      { id: "garantia_prazo", label: "Como mudar o prazo e termos padrão" },
      { id: "root", label: "← Menu principal" },
    ],
  },
  garantia_como: {
    id: "garantia_como",
    title: "Selo antifalsificação",
    answer:
      "Toda OS publicada recebe uma assinatura criptográfica **HMAC-SHA256** gerada no servidor com código único (`MND-XXXX-XXXX-XXXX`) e um **QR Code**.\n\nSe alguém alterar o valor, as peças ou os dias de garantia no PDF ou em um print, a falsificação é descoberta na hora ao escanear o QR Code.",
    keywords: ["hmac", "assinatura", "antifalsificacao", "nao falsificavel"],
    options: [
      { id: "garantia_verificar", label: "Como verificar quando o cliente voltar" },
      { id: "garantia_prazo", label: "Alterar dias e termos de garantia" },
      { id: "cat_garantia", label: "← Voltar para Garantia" },
      { id: "root", label: "Menu principal" },
    ],
  },
  garantia_verificar: {
    id: "garantia_verificar",
    title: "Verificar garantia pelo QR Code",
    answer:
      "Quando o cliente retornar pedindo garantia, basta apontar a câmera do celular para o **QR Code** da nota.\n\nO servidor recalcula a assinatura na hora e mostra:\n• Selo verde **Nota autêntica e íntegra**\n• Se a garantia ainda está **válida** ou já **expirou**\n• Os **dados oficiais** (valor, item, responsável e data) para comparar com a nota.",
    keywords: ["verificar", "escanear", "ler qr", "conferir garantia"],
    options: [
      { id: "garantia_prazo", label: "Mudar prazo padrão de garantia" },
      { id: "cat_garantia", label: "← Voltar para Garantia" },
      { id: "root", label: "Menu principal" },
    ],
  },
  garantia_prazo: {
    id: "garantia_prazo",
    title: "Prazo e termos de garantia",
    answer:
      "Em **Configurações → Mais detalhes**, você define a **Garantia padrão (em dias)** e o texto de **Termos de garantia** que sai em todas as OS.\n\nSe quiser um prazo diferente em uma OS específica, basta ajustar em **Mais opções** dentro do formulário daquela OS.",
    keywords: ["prazo", "dias", "termos", "condicoes"],
    actionLink: { label: "Configurar garantia padrão", href: "/configuracoes" },
    options: [
      { id: "cat_garantia", label: "← Voltar para Garantia" },
      { id: "root", label: "Menu principal" },
    ],
  },

  // 5. Logo e fotos 720p
  cat_midia: {
    id: "cat_midia",
    title: "Logo e fotos 720p",
    answer: "Veja como personalizar sua marca e registrar fotos:",
    keywords: ["logo", "foto", "fotos", "imagem", "camera", "recorte", "720p"],
    options: [
      { id: "midia_logo", label: "Como colocar e recortar a logo da loja" },
      { id: "midia_fotos", label: "Como anexar fotos 720p na OS" },
      { id: "midia_loja", label: "Como mudar nome, WhatsApp e endereço" },
      { id: "root", label: "← Menu principal" },
    ],
  },
  midia_logo: {
    id: "midia_logo",
    title: "Logo da loja (recorte 1:1)",
    answer:
      "1. Abra **Configurações (engrenagem)**.\n2. Clique em **Enviar** ao lado de *Logo da loja*.\n3. Arraste a imagem e ajuste o **zoom** no quadrado 1:1 para não ficar com borda.\n4. Clique em **Usar logo** e depois em **Salvar**.\n\nA logo passa a aparecer na barra superior do site, no comprovante do cliente e no PDF. Ao trocar, a antiga é apagada automaticamente.",
    keywords: ["logo", "logotipo", "recortar", "borda", "icone"],
    actionLink: { label: "Enviar logo agora", href: "/configuracoes" },
    options: [
      { id: "midia_fotos", label: "Como anexar fotos na OS" },
      { id: "cat_midia", label: "← Voltar para Logo e Fotos" },
      { id: "root", label: "Menu principal" },
    ],
  },
  midia_fotos: {
    id: "midia_fotos",
    title: "Anexar fotos 720p na OS",
    answer:
      "Dentro de **Nova OS** ou **Editar OS**, toque em **Adicionar foto** (até 3 fotos por ordem).\n\nO navegador comprime automaticamente cada foto para **720p WebP (~60 KB)** antes de salvar — carrega rápido até no 4G e sai na galeria do cliente (com zoom ao tocar) e no PDF.",
    keywords: ["fotos", "anexar", "camera", "galeria", "720p", "comprimir"],
    options: [
      { id: "midia_logo", label: "Como colocar logo da loja" },
      { id: "cat_midia", label: "← Voltar para Logo e Fotos" },
      { id: "root", label: "Menu principal" },
    ],
  },
  midia_loja: {
    id: "midia_loja",
    title: "Dados da loja",
    answer:
      "Em **Configurações**, você altera o nome do estabelecimento, WhatsApp, endereço, CPF/CNPJ e termos.\n\nEsses dados aparecem automaticamente no cabeçalho de todas as notas enviadas aos clientes.",
    keywords: ["endereco", "endereço", "cnpj", "cpf", "dados da loja", "configuracoes"],
    actionLink: { label: "Abrir Minha Loja", href: "/configuracoes" },
    options: [
      { id: "cat_midia", label: "← Voltar para Logo e Fotos" },
      { id: "root", label: "Menu principal" },
    ],
  },

  // 6. Permissões e segurança
  cat_permissoes: {
    id: "cat_permissoes",
    title: "Quem pode fazer o quê",
    answer: "Veja o que cada pessoa consegue acessar no mandaOS:",
    keywords: ["permissao", "permissão", "quem pode", "seguranca", "segurança", "privacidade", "lgpd"],
    options: [
      { id: "permissoes_quem", label: "O que o cliente vê vs o que eu vejo" },
      { id: "permissoes_seguranca", label: "Meus dados e telefones são seguros?" },
      { id: "root", label: "← Menu principal" },
    ],
  },
  permissoes_quem: {
    id: "permissoes_quem",
    title: "Permissões: Lojista vs Cliente",
    answer:
      "**Você (Lojista logado):** cria, edita e exclui ordens, altera status, marca como pago, gerencia equipe, vê telefones completos e acessa o resumo financeiro.\n\n**Seu Cliente (via link curto):** só visualiza aquela OS específica, pode baixar o PDF, falar com a loja no WhatsApp e clicar em **Aprovar orçamento** (apenas enquanto estiver em orçamento). Ele **nunca** vê seu painel, nem outras OS, nem consegue editar valores.",
    keywords: ["quem pode", "cliente ve", "cliente vê", "editar valores", "painel"],
    options: [
      { id: "permissoes_seguranca", label: "Como os dados são protegidos" },
      { id: "cat_permissoes", label: "← Voltar para Permissões" },
      { id: "root", label: "Menu principal" },
    ],
  },
  permissoes_seguranca: {
    id: "permissoes_seguranca",
    title: "Segurança e privacidade",
    answer:
      "• Cada loja fica isolada por conta própria no banco.\n• O telefone do cliente é **criptografado em AES-256-GCM** no banco e aparece **mascarado** no link público (`(11) •••••-1122`).\n• Os links públicos usam códigos aleatórios de 10 caracteres (~1,1 quatrilhão de combinações) + proteção contra robôs.\n• Cada nota de garantia tem assinatura **HMAC-SHA256** antifraude.",
    keywords: ["criptografia", "aes", "vazamento", "senha", "telefone", "seguro"],
    options: [
      { id: "garantia_como", label: "Como funciona a garantia antifraude" },
      { id: "root", label: "← Menu principal" },
    ],
  },
};

export function findBestNodeForQuery(query: string): AssistantNode {
  const normalized = query
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  let bestNode: AssistantNode | null = null;
  let bestScore = 0;

  for (const node of Object.values(ASSISTANT_NODES)) {
    if (node.id === "root") continue;
    let score = 0;

    for (const kw of node.keywords || []) {
      const cleanKw = kw
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      if (normalized.includes(cleanKw)) {
        score += cleanKw.length > 5 ? 3 : 2;
      }
    }

    const titleClean = node.title
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    if (normalized.includes(titleClean)) score += 4;

    if (score > bestScore) {
      bestScore = score;
      bestNode = node;
    }
  }

  if (bestNode && bestScore >= 2) {
    return bestNode;
  }

  return {
    id: "fallback",
    title: "Ajuda",
    answer:
      "Não encontrei um tópico exato para isso, mas posso te ajudar com qualquer uma das áreas abaixo:",
    options: ROOT_OPTIONS,
  };
}
