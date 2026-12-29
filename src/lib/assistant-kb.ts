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
  { id: "cat_os", label: "Como fazer e mudar pedidos?" },
  { id: "cat_whatsapp", label: "Como mandar no Zap e imprimir?" },
  { id: "cat_equipe", label: "Como colocar quem fez o serviço?" },
  { id: "cat_garantia", label: "Como funciona a garantia?" },
  { id: "cat_midia", label: "Como colocar logo e fotos?" },
  { id: "cat_permissoes", label: "O que o cliente consegue ver?" },
];

export const ASSISTANT_NODES: Record<string, AssistantNode> = {
  root: {
    id: "root",
    title: "Início",
    answer:
      "Oi! Toque na pergunta que você precisa de ajuda:",
    options: ROOT_OPTIONS,
  },

  // 1. Pedidos e orçamentos
  cat_os: {
    id: "cat_os",
    title: "Pedidos e orçamentos",
    answer: "Qual é a sua dúvida sobre pedidos?",
    keywords: ["ordem", "os", "pedido", "orcamento", "orçamento", "criar", "status"],
    options: [
      { id: "os_criar", label: "Como criar um pedido novo?" },
      { id: "os_avancar", label: "Como aprovar ou marcar como pronto?" },
      { id: "os_editar", label: "Errei um dado, como arrumar?" },
      { id: "os_valores", label: "Como colocar desconto ou marcar pago?" },
      { id: "root", label: "← Voltar pro começo" },
    ],
  },
  os_criar: {
    id: "os_criar",
    title: "Como criar um pedido novo?",
    answer:
      "É bem fácil:\n1. Toque no botão preto **+ Nova OS** lá em cima.\n2. Escreva o **nome do cliente** e o **WhatsApp** dele.\n3. Escreva **o que vai fazer** e o **preço**.\n4. Toque em **Criar OS** no final.\n\nPronto! A nota já fica feita.",
    keywords: ["nova os", "criar", "cadastrar", "fazer orçamento", "abrir os", "novo pedido"],
    actionLink: { label: "Fazer pedido agora", href: "/nova" },
    options: [
      { id: "whatsapp_enviar", label: "Como mandar no Zap pro cliente?" },
      { id: "os_valores", label: "Como colocar mais de um serviço?" },
      { id: "cat_os", label: "← Outras dúvidas de pedido" },
      { id: "root", label: "Começo" },
    ],
  },
  os_avancar: {
    id: "os_avancar",
    title: "Como aprovar ou marcar como pronto?",
    answer:
      "1. Toque no pedido na lista para abrir.\n2. Logo em cima aparece o botão preto para ir pra próxima etapa:\n• **Aprovar orçamento**\n• **Iniciar serviço** ou **Marcar pronta**\n• **Marcar entregue**\n\nSó tocar no botão e já muda na hora!",
    keywords: ["status", "pronta", "pronto", "entregue", "aprovada", "aprovar", "iniciar", "finalizar"],
    options: [
      { id: "whatsapp_aprovar", label: "O cliente consegue aprovar sozinho?" },
      { id: "whatsapp_tempo_real", label: "O cliente vê quando ficar pronto?" },
      { id: "cat_os", label: "← Outras dúvidas de pedido" },
      { id: "root", label: "Começo" },
    ],
  },
  os_editar: {
    id: "os_editar",
    title: "Errei um dado, como arrumar?",
    answer:
      "Toque no **desenho do lápis** bem do lado do nome do cliente.\n\nVocê muda o que quiser e toca em **Salvar** lá embaixo.\n\nSe quiser **apagar o pedido**, toque em **Excluir** lá em cima nessa mesma tela.",
    keywords: ["editar", "alterar", "corrigir", "arrumar", "errei", "excluir", "apagar"],
    options: [
      { id: "os_avancar", label: "Como marcar como pronto?" },
      { id: "cat_os", label: "← Outras dúvidas de pedido" },
      { id: "root", label: "Começo" },
    ],
  },
  os_valores: {
    id: "os_valores",
    title: "Mais itens, desconto e pago",
    answer:
      "**Para colocar mais de um serviço ou peça:**\nToque em **+ Adicionar item** e coloque cada preço separado. A conta soma sozinha.\n\n**Para dar desconto ou marcar Pago:**\nToque em **Mais opções** no pedido (ou nos **3 pontinhos •••** lá em cima da nota).",
    keywords: ["valor", "preco", "preço", "desconto", "pago", "pix", "itens", "peças"],
    options: [
      { id: "whatsapp_pdf", label: "Como imprimir a nota?" },
      { id: "cat_os", label: "← Outras dúvidas de pedido" },
      { id: "root", label: "Começo" },
    ],
  },

  // 2. Zap e impressão
  cat_whatsapp: {
    id: "cat_whatsapp",
    title: "Zap e impressão",
    answer: "O que você quer saber sobre mandar pro cliente?",
    keywords: ["whatsapp", "zap", "link", "pdf", "imprimir", "enviar", "mandar"],
    options: [
      { id: "whatsapp_enviar", label: "Como mandar a nota no Zap?" },
      { id: "whatsapp_aprovar", label: "Um cliente consegue aprovar um orçamento?" },
      { id: "whatsapp_tempo_real", label: "Preciso mandar outro link quando ficar pronto?" },
      { id: "whatsapp_pdf", label: "Como imprimir ou salvar a nota?" },
      { id: "root", label: "← Voltar pro começo" },
    ],
  },
  whatsapp_enviar: {
    id: "whatsapp_enviar",
    title: "Como mandar no Zap?",
    answer:
      "1. Toque no **botão preto do WhatsApp** do lado do pedido.\n2. O seu WhatsApp já vai abrir na conversa do cliente com a mensagem pronta.\n3. Aí é só tocar na setinha de enviar!",
    keywords: ["mandar", "enviar whatsapp", "compartilhar", "mensagem", "zap"],
    options: [
      { id: "whatsapp_aprovar", label: "O cliente consegue aprovar o orçamento?" },
      { id: "whatsapp_tempo_real", label: "Preciso mandar outro link depois?" },
      { id: "cat_whatsapp", label: "← Outras dúvidas de Zap" },
      { id: "root", label: "Começo" },
    ],
  },
  whatsapp_aprovar: {
    id: "whatsapp_aprovar",
    title: "Um cliente consegue aprovar um orçamento?",
    answer:
      "**Sim!** Quando você manda um orçamento no Zap, o cliente abre o link, digita os **4 últimos números do WhatsApp** dele e vê um botão **Aprovar orçamento**.\n\nQuando ele aperta esse botão, o pedido já muda para **Aprovada** sozinho no seu celular!",
    keywords: ["aprovar", "aprovacao", "aprovação", "cliente aprova", "consegue aprovar"],
    options: [
      { id: "permissoes_quem", label: "O cliente pode mudar o preço?" },
      { id: "os_avancar", label: "Como marcar como pronto depois?" },
      { id: "cat_whatsapp", label: "← Outras dúvidas de Zap" },
      { id: "root", label: "Começo" },
    ],
  },
  whatsapp_tempo_real: {
    id: "whatsapp_tempo_real",
    title: "Preciso mandar outro link depois?",
    answer:
      "**Não precisa!** O mesmo link que você mandou no começo atualiza sozinho.\n\nQuando você mudar para **Pronta**, o cliente vê na hora na tela dele sem precisar fazer nada.",
    keywords: ["atualiza", "outro link", "recarregar", "sozinha", "na hora"],
    options: [
      { id: "os_avancar", label: "Como mudar para pronto?" },
      { id: "cat_whatsapp", label: "← Outras dúvidas de Zap" },
      { id: "root", label: "Começo" },
    ],
  },
  whatsapp_pdf: {
    id: "whatsapp_pdf",
    title: "Como imprimir ou salvar a nota?",
    answer:
      "1. Abra o pedido.\n2. Toque no botão **PDF** lá em cima.\n3. Escolha **Salvar como PDF** ou a sua impressora.\n\nA nota sai certinha em 1 folha inteira, com o preço de cada item e a garantia.",
    keywords: ["pdf", "imprimir", "impressora", "folha", "papel"],
    options: [
      { id: "garantia_como", label: "Pra que serve o quadradinho (QR Code) no final?" },
      { id: "midia_logo", label: "Como colocar a foto da minha loja na nota?" },
      { id: "cat_whatsapp", label: "← Outras dúvidas de Zap" },
      { id: "root", label: "Começo" },
    ],
  },

  // 3. Equipe
  cat_equipe: {
    id: "cat_equipe",
    title: "Quem fez o serviço",
    answer: "O que você quer fazer sobre quem trabalha com você?",
    keywords: ["equipe", "responsavel", "responsável", "tecnico", "técnico", "funcionario", "trabalhador"],
    options: [
      { id: "equipe_cadastrar", label: "Como cadastrar quem trabalha comigo?" },
      { id: "equipe_trocar", label: "Como trocar quem fez o serviço?" },
      { id: "equipe_filtrar", label: "Como ver o que cada pessoa fez?" },
      { id: "root", label: "← Voltar pro começo" },
    ],
  },
  equipe_cadastrar: {
    id: "equipe_cadastrar",
    title: "Como cadastrar quem trabalha comigo?",
    answer:
      "1. Toque na **rodinha (engrenagem)** lá em cima.\n2. Em **Responsáveis pelo serviço**, escreva o nome da pessoa e toque em **Adicionar**.\n3. Toque em **Salvar** lá embaixo.\n\nSe você trabalha sozinho (só 1 nome), o seu nome já entra sozinho em todo pedido!",
    keywords: ["cadastrar responsavel", "adicionar tecnico", "colocar responsavel", "equipe"],
    actionLink: { label: "Ir para Minha loja", href: "/configuracoes" },
    options: [
      { id: "equipe_trocar", label: "Como trocar quem fez um pedido?" },
      { id: "equipe_filtrar", label: "Como ver o que cada um fez?" },
      { id: "cat_equipe", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },
  equipe_trocar: {
    id: "equipe_trocar",
    title: "Como trocar quem fez o serviço?",
    answer:
      "Dentro do pedido (na hora de criar ou editar), olhe a linha **Responsável** logo abaixo do preço total.\n\nToque em **Trocar** e escolha o nome da pessoa!",
    keywords: ["trocar responsavel", "mudar tecnico", "quem fez"],
    options: [
      { id: "equipe_filtrar", label: "Como ver o que cada pessoa fez?" },
      { id: "cat_equipe", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },
  equipe_filtrar: {
    id: "equipe_filtrar",
    title: "Como ver o que cada pessoa fez?",
    answer:
      "1. Na tela dos pedidos, toque no botão **Filtros** do lado da busca.\n2. Escolha o nome da pessoa em **Responsável**.\n\nVocê também pode escolher a **data** (*Hoje, 7 dias, 30 dias*) para ver quanto cada um fez no mês!",
    keywords: ["filtrar", "filtro", "relatorio", "data", "periodo", "mes"],
    actionLink: { label: "Ver meus pedidos", href: "/app" },
    options: [
      { id: "cat_equipe", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },

  // 4. Garantia
  cat_garantia: {
    id: "cat_garantia",
    title: "Garantia",
    answer: "O que você quer saber sobre a garantia?",
    keywords: ["garantia", "qr", "qrcode", "selo", "autentica", "falsificar", "fraude"],
    options: [
      { id: "garantia_como", label: "O cliente consegue falsificar a nota?" },
      { id: "garantia_verificar", label: "Como ver se a garantia ainda vale?" },
      { id: "garantia_prazo", label: "Como mudar os dias de garantia?" },
      { id: "root", label: "← Voltar pro começo" },
    ],
  },
  garantia_como: {
    id: "garantia_como",
    title: "O cliente consegue falsificar a nota?",
    answer:
      "**Não consegue!** Toda nota tem um **código único** e um **QR Code** no final.\n\nSe alguém tentar mexer no papel ou num print, leia o QR Code. Digite os **4 últimos números do WhatsApp** do cliente para ver o valor verdadeiro salvo no sistema.",
    keywords: ["assinatura", "antifalsificacao", "nao falsificavel", "falsa", "falsificar"],
    options: [
      { id: "garantia_verificar", label: "Como conferir usando o celular?" },
      { id: "garantia_prazo", label: "Como mudar os dias de garantia?" },
      { id: "cat_garantia", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },
  garantia_verificar: {
    id: "garantia_verificar",
    title: "Como ver se a garantia ainda vale?",
    answer:
      "1. Abra a câmera do seu celular.\n2. Aponte para o **QR Code** no final da nota do cliente.\n3. Toque no link que aparecer.\n\nVai abrir a tela de verificação, que mostra se a nota é **autêntica** e a situação da garantia.\n\nPara ver o nome, o item e o valor, é preciso digitar os **4 últimos números do WhatsApp** do cliente.",
    keywords: ["verificar", "escanear", "ler qr", "conferir garantia", "vale"],
    options: [
      { id: "garantia_prazo", label: "Como mudar os dias de garantia?" },
      { id: "cat_garantia", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },
  garantia_prazo: {
    id: "garantia_prazo",
    title: "Como mudar os dias de garantia?",
    answer:
      "1. Toque na **rodinha (engrenagem)** lá em cima.\n2. Toque em **Mais detalhes**.\n3. Mude os **dias de garantia** e o texto das suas regras.\n4. Toque em **Salvar**.",
    keywords: ["prazo", "dias", "termos", "condicoes", "regras"],
    actionLink: { label: "Mudar garantia agora", href: "/configuracoes" },
    options: [
      { id: "cat_garantia", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },

  // 5. Logo e fotos
  cat_midia: {
    id: "cat_midia",
    title: "Logo e fotos",
    answer: "O que você quer colocar de imagem?",
    keywords: ["logo", "foto", "fotos", "imagem", "camera", "recorte"],
    options: [
      { id: "midia_logo", label: "Como colocar a foto da minha loja?" },
      { id: "midia_fotos", label: "Como colocar foto do serviço no pedido?" },
      { id: "midia_loja", label: "Como mudar o nome e endereço da loja?" },
      { id: "root", label: "← Voltar pro começo" },
    ],
  },
  midia_logo: {
    id: "midia_logo",
    title: "Como colocar a foto da minha loja?",
    answer:
      "1. Toque na **rodinha (engrenagem)** lá em cima.\n2. Toque em **Enviar** do lado de *Logo da loja*.\n3. Arraste a imagem com o dedo para deixar certinha no quadrado.\n4. Toque em **Usar logo** e depois em **Salvar**.\n\nPronto! Sua logo aparece no site e nas notas dos clientes.",
    keywords: ["logo", "logotipo", "recortar", "borda", "icone", "foto da loja"],
    actionLink: { label: "Colocar logo agora", href: "/configuracoes" },
    options: [
      { id: "midia_fotos", label: "Como colocar foto do serviço?" },
      { id: "cat_midia", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },
  midia_fotos: {
    id: "midia_fotos",
    title: "Como colocar foto do serviço?",
    answer:
      "Dentro do pedido, toque em **Adicionar foto** (dá para colocar até 3 fotos).\n\nVocê pode tirar foto na hora pela câmera ou escolher da galeria. É ótimo para mostrar como o item chegou ou como ficou pronto!",
    keywords: ["fotos", "anexar", "camera", "galeria", "tirar foto"],
    options: [
      { id: "midia_logo", label: "Como colocar a logo da loja?" },
      { id: "cat_midia", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },
  midia_loja: {
    id: "midia_loja",
    title: "Como mudar nome e endereço da loja?",
    answer:
      "1. Toque na **rodinha (engrenagem)** lá em cima.\n2. Escreva o nome da sua loja, seu WhatsApp e seu endereço.\n3. Toque em **Salvar**.\n\nTudo isso já sai certinho no topo das notas.",
    keywords: ["endereco", "endereço", "cnpj", "cpf", "dados da loja", "configuracoes"],
    actionLink: { label: "Abrir Minha loja", href: "/configuracoes" },
    options: [
      { id: "cat_midia", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },

  // 6. Permissões e segurança
  cat_permissoes: {
    id: "cat_permissoes",
    title: "O que o cliente vê?",
    answer: "Qual é a sua dúvida?",
    keywords: ["permissao", "permissão", "quem pode", "seguranca", "segurança", "privacidade"],
    options: [
      { id: "permissoes_quem", label: "O cliente pode mudar o preço ou ver outros pedidos?" },
      { id: "permissoes_seguranca", label: "O número do cliente fica escondido?" },
      { id: "root", label: "← Voltar pro começo" },
    ],
  },
  permissoes_quem: {
    id: "permissoes_quem",
    title: "O cliente pode mudar o preço?",
    answer:
      "**Nunca!** Pelo link que você manda no Zap, o cliente digita os **4 últimos números do WhatsApp** dele e **só consegue ver a nota dele**, imprimir o PDF, te chamar no Zap e apertar **Aprovar orçamento**.\n\nEle **não consegue** mudar preço, nem apagar nada, nem ver os seus outros clientes.",
    keywords: ["quem pode", "cliente ve", "cliente vê", "mudar preco", "mudar preço", "alterar"],
    options: [
      { id: "permissoes_seguranca", label: "O número do cliente fica seguro?" },
      { id: "cat_permissoes", label: "← Voltar" },
      { id: "root", label: "Começo" },
    ],
  },
  permissoes_seguranca: {
    id: "permissoes_seguranca",
    title: "Os dados ficam seguros?",
    answer:
      "**Sim!**\n• Só você entra na sua conta com seu e-mail e senha.\n• A nota completa só abre com os **4 últimos números do WhatsApp** do cliente. Quem conhece o telefone dele consegue abrir.\n• O telefone do cliente aparece tampado no link (`(11) •••••-1122`).\n• Ninguém consegue adivinhar o link de outro cliente.",
    keywords: ["criptografia", "vazamento", "senha", "telefone", "seguro", "escondido"],
    options: [
      { id: "garantia_como", label: "O cliente consegue falsificar a nota?" },
      { id: "root", label: "← Voltar pro começo" },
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
      "Não entendi bem o que você escreveu, mas toque numa pergunta abaixo que eu te ajudo:",
    options: ROOT_OPTIONS,
  };
}
