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
  { id: "cat_os", label: "Criar e editar pedidos" },
  { id: "cat_whatsapp", label: "Enviar pro cliente e imprimir" },
  { id: "cat_equipe", label: "Minha equipe (quem fez)" },
  { id: "cat_garantia", label: "Garantia e QR Code" },
  { id: "cat_midia", label: "Logo da loja e fotos" },
  { id: "cat_permissoes", label: "O que o cliente vê" },
];

export const ASSISTANT_NODES: Record<string, AssistantNode> = {
  root: {
    id: "root",
    title: "Início",
    answer:
      "Oi! Como posso te ajudar agora? Escolha uma opção ou escreva sua dúvida:",
    options: ROOT_OPTIONS,
  },

  // 1. Criar e editar pedidos
  cat_os: {
    id: "cat_os",
    title: "Criar e editar pedidos",
    answer: "O que você precisa fazer no pedido?",
    keywords: ["ordem", "os", "pedido", "orcamento", "orçamento", "criar", "status"],
    options: [
      { id: "os_criar", label: "Como criar um orçamento ou pedido" },
      { id: "os_avancar", label: "Como marcar como pronto ou entregue" },
      { id: "os_editar", label: "Como corrigir ou apagar um pedido" },
      { id: "os_valores", label: "Colocar vários serviços, desconto e pago" },
      { id: "root", label: "← Voltar ao início" },
    ],
  },
  os_criar: {
    id: "os_criar",
    title: "Criar orçamento ou pedido",
    answer:
      "1. Toque em **+ Nova OS** no topo da tela.\n2. Coloque o nome do cliente, WhatsApp, o que será feito e o valor.\n3. Se quiser colocar prazo, garantia ou desconto, toque em **Mais opções**.\n4. Toque em **Criar OS** — a nota já fica pronta para mandar no WhatsApp.",
    keywords: ["nova os", "criar", "cadastrar", "fazer orçamento", "abrir os", "novo pedido"],
    actionLink: { label: "Criar pedido agora", href: "/nova" },
    options: [
      { id: "os_valores", label: "Colocar vários itens ou desconto" },
      { id: "whatsapp_enviar", label: "Como mandar no WhatsApp" },
      { id: "cat_os", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  os_avancar: {
    id: "os_avancar",
    title: "Marcar pronto ou entregue",
    answer:
      "Abra o pedido clicando nele na lista. Logo no começo da nota você vai ver o botão da próxima etapa:\n• **Orçamento** → *Aprovar orçamento*\n• **Aprovada** → *Iniciar serviço* ou *Marcar pronta*\n• **Em andamento** → *Marcar pronta*\n• **Pronta** → *Marcar entregue*\n\nSe precisar cancelar ou voltar uma etapa, toque no botão **•••** lá em cima.",
    keywords: ["status", "pronta", "pronto", "entregue", "aprovada", "iniciar", "finalizar"],
    options: [
      { id: "whatsapp_tempo_real", label: "O cliente vê a mudança na hora?" },
      { id: "os_editar", label: "Como corrigir um pedido" },
      { id: "cat_os", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  os_editar: {
    id: "os_editar",
    title: "Corrigir ou apagar pedido",
    answer:
      "Toque no **ícone de lápis** bem ao lado do nome do cliente na lista, ou no botão **Editar** ao lado do nome dentro da nota.\n\nPara apagar o pedido, entre em **Editar** e toque em **Excluir** no canto superior direito.",
    keywords: ["editar", "alterar", "corrigir", "excluir", "apagar", "deletar"],
    options: [
      { id: "os_avancar", label: "Como marcar como pronto" },
      { id: "cat_os", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  os_valores: {
    id: "os_valores",
    title: "Vários serviços, desconto e pago",
    answer:
      "No formulário do pedido, toque em **+ Adicionar item** para colocar peças e mão de obra separados — o valor total é somado sozinho e sai detalhado na nota.\n\nPara colocar **desconto** ou marcar como **Pago** (PIX, cartão ou dinheiro), toque em **Mais opções** ou no botão **•••** dentro da nota.",
    keywords: ["valor", "preco", "preço", "desconto", "pago", "pix", "itens", "peças"],
    options: [
      { id: "whatsapp_pdf", label: "Como imprimir ou salvar a nota" },
      { id: "cat_os", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },

  // 2. Enviar pro cliente e imprimir
  cat_whatsapp: {
    id: "cat_whatsapp",
    title: "Enviar pro cliente e imprimir",
    answer: "Como você quer enviar a nota para o seu cliente?",
    keywords: ["whatsapp", "zap", "link", "pdf", "imprimir", "enviar", "mandar"],
    options: [
      { id: "whatsapp_enviar", label: "Como mandar no WhatsApp" },
      { id: "whatsapp_tempo_real", label: "O cliente vê quando ficar pronto?" },
      { id: "whatsapp_pdf", label: "Como imprimir ou salvar em PDF" },
      { id: "whatsapp_aprovar", label: "Como o cliente aprova o orçamento" },
      { id: "root", label: "← Voltar ao início" },
    ],
  },
  whatsapp_enviar: {
    id: "whatsapp_enviar",
    title: "Mandar no WhatsApp",
    answer:
      "Toque no ícone do **WhatsApp** direto no pedido na lista (ou no botão **WhatsApp** no topo da nota).\n\nO aplicativo já abre a conversa com o cliente com a mensagem pronta e o link da nota — é só tocar em enviar.",
    keywords: ["mandar", "enviar whatsapp", "compartilhar", "mensagem"],
    options: [
      { id: "whatsapp_tempo_real", label: "O link atualiza quando eu mudar?" },
      { id: "whatsapp_aprovar", label: "Como o cliente aprova pelo celular" },
      { id: "cat_whatsapp", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  whatsapp_tempo_real: {
    id: "whatsapp_tempo_real",
    title: "Atualização na hora",
    answer:
      "Sim! O mesmo link que você mandou no começo serve até o final do serviço.\n\nMesmo que o cliente deixe a página aberta no celular, ela **atualiza sozinha** em poucos segundos — não precisa mandar outro link.",
    keywords: ["atualiza", "tempo real", "recarregar", "sozinha", "na hora"],
    options: [
      { id: "os_avancar", label: "Como marcar como pronto" },
      { id: "cat_whatsapp", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  whatsapp_pdf: {
    id: "whatsapp_pdf",
    title: "Imprimir ou salvar em PDF",
    answer:
      "Abra o pedido e toque no botão **PDF** no topo. Depois escolha **Salvar como PDF** ou a sua impressora.\n\nA nota já sai certinha ocupando uma folha inteira, com sua logo, o valor de cada serviço, a garantia e o **QR Code** no rodapé.",
    keywords: ["pdf", "imprimir", "impressora", "folha", "papel"],
    options: [
      { id: "garantia_como", label: "Para que serve o QR Code na nota" },
      { id: "midia_logo", label: "Como colocar minha logo na nota" },
      { id: "cat_whatsapp", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  whatsapp_aprovar: {
    id: "whatsapp_aprovar",
    title: "Aprovação do cliente",
    answer:
      "Enquanto o pedido estiver como **Orçamento**, o cliente vê um botão **Aprovar orçamento** no link que recebeu.\n\nQuando ele tocar em aprovar, o pedido já muda para **Aprovada** automaticamente no seu painel.",
    keywords: ["aprovar", "aprovacao", "aprovação", "cliente aprova"],
    options: [
      { id: "permissoes_quem", label: "O cliente pode mudar o valor?" },
      { id: "cat_whatsapp", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },

  // 3. Minha equipe
  cat_equipe: {
    id: "cat_equipe",
    title: "Minha equipe",
    answer: "Veja como controlar quem fez cada serviço:",
    keywords: ["equipe", "responsavel", "responsável", "tecnico", "técnico", "funcionario", "trabalhador"],
    options: [
      { id: "equipe_cadastrar", label: "Como cadastrar minha equipe" },
      { id: "equipe_trocar", label: "Como trocar quem fez o serviço" },
      { id: "equipe_filtrar", label: "Ver todos os serviços de uma pessoa" },
      { id: "root", label: "← Voltar ao início" },
    ],
  },
  equipe_cadastrar: {
    id: "equipe_cadastrar",
    title: "Cadastrar equipe",
    answer:
      "1. Toque no ícone de **Engrenagem** lá em cima.\n2. Em **Responsáveis pelo serviço**, escreva o nome de cada pessoa e toque em **Adicionar**.\n3. Toque em **Salvar**.\n\nSe você trabalha sozinho (só 1 nome cadastrado), seu nome já entra sozinho em todo pedido novo!",
    keywords: ["cadastrar responsavel", "adicionar tecnico", "colocar responsavel", "equipe"],
    actionLink: { label: "Abrir configurações da loja", href: "/configuracoes" },
    options: [
      { id: "equipe_trocar", label: "Como trocar o responsável do pedido" },
      { id: "equipe_filtrar", label: "Ver serviços de cada pessoa" },
      { id: "cat_equipe", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  equipe_trocar: {
    id: "equipe_trocar",
    title: "Trocar responsável",
    answer:
      "Ao criar ou editar um pedido, olhe a linha **Responsável** (logo abaixo do valor total) e toque em **Trocar**.\n\nVocê pode escolher outra pessoa da equipe ou digitar um nome na hora.",
    keywords: ["trocar responsavel", "mudar tecnico", "quem fez"],
    options: [
      { id: "equipe_filtrar", label: "Filtrar pedidos por pessoa" },
      { id: "cat_equipe", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  equipe_filtrar: {
    id: "equipe_filtrar",
    title: "Filtrar pedidos por pessoa e data",
    answer:
      "Na lista de pedidos, toque no botão **Filtros** ao lado da busca.\n\nLá você pode filtrar por **Responsável**, **Período** (*Hoje, 7 dias, 30 dias* ou escolher a data), **Nome do cliente** e ainda ordenar por **Maior valor** ou **Nome**.",
    keywords: ["filtrar", "filtro", "relatorio", "data", "periodo"],
    actionLink: { label: "Ir para meus pedidos", href: "/app" },
    options: [
      { id: "cat_equipe", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },

  // 4. Garantia e QR Code
  cat_garantia: {
    id: "cat_garantia",
    title: "Garantia e QR Code",
    answer: "Veja como a nota de garantia protege você e seu cliente:",
    keywords: ["garantia", "qr", "qrcode", "selo", "autentica", "falsificar", "fraude"],
    options: [
      { id: "garantia_como", label: "Por que a nota não pode ser falsificada?" },
      { id: "garantia_verificar", label: "Como conferir a garantia pelo QR Code" },
      { id: "garantia_prazo", label: "Como mudar os dias e regras de garantia" },
      { id: "root", label: "← Voltar ao início" },
    ],
  },
  garantia_como: {
    id: "garantia_como",
    title: "Nota de garantia segura",
    answer:
      "Cada nota ganha um **código exclusivo** (`MND-XXXX-XXXX-XXXX`) e um **QR Code** ligados aos dados originais salvos no sistema.\n\nSe alguém tentar alterar o valor, a data ou os dias de garantia em um print ou papel impresso, basta ler o QR Code para ver na hora os dados verdadeiros.",
    keywords: ["assinatura", "antifalsificacao", "nao falsificavel", "falsa"],
    options: [
      { id: "garantia_verificar", label: "Como conferir quando o cliente voltar" },
      { id: "garantia_prazo", label: "Mudar dias de garantia padrão" },
      { id: "cat_garantia", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  garantia_verificar: {
    id: "garantia_verificar",
    title: "Conferir garantia pelo QR Code",
    answer:
      "Quando o cliente voltar com a nota, aponte a câmera do seu celular para o **QR Code** no rodapé.\n\nVai abrir uma tela oficial mostrando:\n• Selo verde **Nota autêntica**\n• Se a garantia ainda está **dentro do prazo** ou **vencida**\n• O **valor e serviço oficiais** para você comparar na hora.",
    keywords: ["verificar", "escanear", "ler qr", "conferir garantia"],
    options: [
      { id: "garantia_prazo", label: "Mudar prazo de garantia" },
      { id: "cat_garantia", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  garantia_prazo: {
    id: "garantia_prazo",
    title: "Dias e regras de garantia",
    answer:
      "Toque na **Engrenagem → Mais detalhes** para definir a quantidade padrão de dias de garantia e o texto das regras que aparece no rodapé das notas.\n\nSe um pedido específico tiver garantia diferente, você pode mudar só nele em **Mais opções**.",
    keywords: ["prazo", "dias", "termos", "condicoes", "regras"],
    actionLink: { label: "Configurar garantia", href: "/configuracoes" },
    options: [
      { id: "cat_garantia", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },

  // 5. Logo da loja e fotos
  cat_midia: {
    id: "cat_midia",
    title: "Logo da loja e fotos",
    answer: "Deixe as notas com a cara da sua loja e registre fotos do serviço:",
    keywords: ["logo", "foto", "fotos", "imagem", "camera", "recorte"],
    options: [
      { id: "midia_logo", label: "Como colocar a logo da minha loja" },
      { id: "midia_fotos", label: "Como anexar fotos do serviço no pedido" },
      { id: "midia_loja", label: "Mudar nome, WhatsApp e endereço" },
      { id: "root", label: "← Voltar ao início" },
    ],
  },
  midia_logo: {
    id: "midia_logo",
    title: "Colocar a logo da loja",
    answer:
      "1. Toque na **Engrenagem** no topo.\n2. Ao lado de *Logo da loja*, toque em **Enviar**.\n3. Arraste a imagem e ajuste o zoom para enquadrar certinho no quadrado.\n4. Toque em **Usar logo** e depois em **Salvar**.\n\nSua logo aparece no topo do sistema, no link do cliente e na impressão.",
    keywords: ["logo", "logotipo", "recortar", "borda", "icone"],
    actionLink: { label: "Colocar minha logo", href: "/configuracoes" },
    options: [
      { id: "midia_fotos", label: "Como anexar fotos no pedido" },
      { id: "cat_midia", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  midia_fotos: {
    id: "midia_fotos",
    title: "Anexar fotos do serviço",
    answer:
      "Ao criar ou editar um pedido, toque em **Adicionar foto** (você pode colocar até 3 fotos da câmera ou da galeria).\n\nO sistema diminui o peso da foto sozinho para enviar bem rápido pelo celular — ótimo para registrar como o item chegou ou o serviço pronto.",
    keywords: ["fotos", "anexar", "camera", "galeria", "tirar foto"],
    options: [
      { id: "midia_logo", label: "Como colocar logo da loja" },
      { id: "cat_midia", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  midia_loja: {
    id: "midia_loja",
    title: "Dados da loja",
    answer:
      "Na **Engrenagem (Minha loja)** você muda o nome da sua empresa, seu WhatsApp, endereço e CPF/CNPJ.\n\nEssas informações saem automaticamente no topo de toda nota enviada aos clientes.",
    keywords: ["endereco", "endereço", "cnpj", "cpf", "dados da loja", "configuracoes"],
    actionLink: { label: "Abrir Minha loja", href: "/configuracoes" },
    options: [
      { id: "cat_midia", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },

  // 6. O que o cliente vê e segurança
  cat_permissoes: {
    id: "cat_permissoes",
    title: "O que o cliente vê",
    answer: "Veja o que fica visível para o cliente e como seus dados ficam protegidos:",
    keywords: ["permissao", "permissão", "quem pode", "seguranca", "segurança", "privacidade", "lgpd"],
    options: [
      { id: "permissoes_quem", label: "O que o cliente pode fazer no link?" },
      { id: "permissoes_seguranca", label: "Os dados dos clientes ficam seguros?" },
      { id: "root", label: "← Voltar ao início" },
    ],
  },
  permissoes_quem: {
    id: "permissoes_quem",
    title: "O que o cliente vê",
    answer:
      "**Você (dono da conta):** cria, edita e apaga pedidos, muda status, controla pagamentos, vê seu faturamento e gerencia a equipe.\n\n**Seu cliente (pelo link):** só vê a própria nota, pode baixar/imprimir o PDF, chamar sua loja no WhatsApp e clicar em **Aprovar orçamento**. Ele **nunca** vê seu painel, outros clientes nem consegue alterar valores.",
    keywords: ["quem pode", "cliente ve", "cliente vê", "editar valores", "painel"],
    options: [
      { id: "permissoes_seguranca", label: "Os dados ficam protegidos?" },
      { id: "cat_permissoes", label: "← Voltar" },
      { id: "root", label: "Início" },
    ],
  },
  permissoes_seguranca: {
    id: "permissoes_seguranca",
    title: "Proteção dos dados",
    answer:
      "• Cada loja tem sua própria conta separada por login e senha.\n• O número de WhatsApp do cliente fica protegido no banco e aparece escondido no link público (`(11) •••••-1122`).\n• Cada nota tem um link exclusivo impossível de adivinhar e garantia com QR Code verificável.",
    keywords: ["criptografia", "vazamento", "senha", "telefone", "seguro"],
    options: [
      { id: "garantia_como", label: "Como funciona a garantia segura" },
      { id: "root", label: "← Voltar ao início" },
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
      "Não entendi certinho essa pergunta, mas escolha um dos assuntos abaixo que eu te explico passo a passo:",
    options: ROOT_OPTIONS,
  };
}
