import { prisma } from "./prisma";
import { emoji, emojiOr } from "./emojis";

export type PanelType = "TICKETS" | "SET" | "FARM" | "PONTO" | "ENCOMENDAS" | "BAU" | "AUSENCIA";

export const PANEL_TYPES: PanelType[] = ["TICKETS", "SET", "FARM", "PONTO", "ENCOMENDAS", "BAU", "AUSENCIA"];

export const PANEL_LABELS: Record<PanelType, string> = {
  TICKETS: "Tickets",
  SET: "Pedir Set",
  FARM: "Farm",
  PONTO: "Bate-Ponto",
  ENCOMENDAS: "Encomendas",
  BAU: "Baú / Estoque",
  AUSENCIA: "Ausências",
};

export type ButtonStyleName = "Primary" | "Secondary" | "Success" | "Danger";

export interface PanelEmbedConfig {
  title: string;
  description: string;
  colorHex: string;
  bannerUrl: string;
  thumbnailUrl: string;
  footerText: string;
}

export interface PanelButtonConfig {
  label: string;
  emoji: string;
  style: ButtonStyleName;
}

export interface TicketCategoryConfig {
  label: string;
  emoji: string;
  value: string;
}

export interface OrderProduct {
  name: string;
  emoji: string;
  priceCents: number;
}

/** Mensagem no privado (DM) disparada quando o membro usa o módulo. */
export interface PanelDmConfig {
  enabled: boolean;
  title: string;
  description: string;
  colorHex: string;
  thumbnailUrl: string;
  footerText: string;
}

export interface PanelConfig {
  embed: PanelEmbedConfig;
  button: PanelButtonConfig;
  messages: Record<string, string>;
  channelPattern: string;
  categories: TicketCategoryConfig[];
  /** Catálogo de encomendas (preço normal, em centavos). */
  products?: OrderProduct[];
  /** Desconto aplicado no preço de parceria (0-100). */
  partnerDiscount?: number;
  /** Mensagem no privado do membro. */
  dm: PanelDmConfig;
}

const baseDm: PanelDmConfig = {
  enabled: false,
  title: "",
  description: "",
  colorHex: "#FF8A1F",
  thumbnailUrl: "",
  footerText: "{faccao_nome} • {guild_name}",
};

/** Config usado quando a guild ainda não customizou nada. */
export function defaultPanelConfig(type: PanelType): PanelConfig {
  const base: PanelConfig = {
    embed: {
      title: "",
      description: "",
      colorHex: "#FF8A1F",
      bannerUrl: "",
      thumbnailUrl: "",
      footerText: "{faccao_nome} • {guild_name}",
    },
    button: { label: "Abrir", emoji: emoji("ticket"), style: "Primary" },
    messages: {},
    channelPattern: "ticket-{username}",
    categories: [],
    products: [],
    partnerDiscount: 20,
    dm: { ...baseDm },
  };

  switch (type) {
    case "TICKETS":
      return {
        ...base,
        embed: {
          ...base.embed,
          title: `${emoji("ticket")} Central de Atendimento — {faccao_nome}`,
          description:
            "Precisa falar com a facção? Abra um ticket abaixo e nossa equipe responde o mais rápido possível.\n\n**Tempo médio de resposta:** até 15 minutos.",
        },
        button: { label: "Abrir Ticket", emoji: emoji("ticket"), style: "Primary" },
        channelPattern: "ticket-{username}-{protocolo}",
        categories: [
          { label: "Suporte", emoji: `${emoji("gear")}`, value: "suporte" },
          { label: "Denúncias", emoji: `${emoji("warning")}`, value: "denuncias" },
          { label: "Parcerias", emoji: `${emoji("partnership")}`, value: "parcerias" },
          { label: "Encomendas", emoji: `${emoji("product")}`, value: "encomendas" },
        ],
        messages: {
          welcome:
            "Olá {user_mention}! Seu ticket de **{categoria}** foi aberto.\n**Protocolo:** `{protocolo}`\n\nDescreva sua solicitação com calma que já já alguém assume.",
          claimed: `${emoji("profile")} O ticket foi assumido por {user_mention}.`,
          addedMember: `${emoji("add")} {user_mention} foi adicionado ao ticket.`,
          notified: `${emoji("send")} O solicitante foi notificado por DM.`,
          closed: `${emoji("lock")} Ticket \`{protocolo}\` encerrado por {user_mention}. Transcrição enviada para os logs.`,
          logTitle: "Ticket encerrado",
        },
        dm: {
          ...baseDm,
          enabled: true,
          title: `${emoji("ticket")} Ticket aberto — {faccao_nome}`,
          description:
            "Olá {user_mention}! Seu ticket de **{categoria}** foi registrado.\n**Protocolo:** `{protocolo}`\n\nNossa equipe já foi avisada — pode acompanhar pelo canal do ticket.",
        },
      };
    case "SET":
      return {
        ...base,
        embed: {
          ...base.embed,
          title: `${emoji("member")} Recrutamento Aberto — {faccao_nome}`,
          description:
            "Quer entrar para a facção? Clique no botão abaixo e preencha sua ficha.\n\nNossa gerência avalia todas as inscrições.",
        },
        button: { label: "Pedir Set", emoji: emoji("member"), style: "Success" },
        channelPattern: "farm-{rp_id}-{rp_nome}",
        messages: {
          welcome: "Ficha recebida! Aguarde a avaliação da gerência.",
          modalTitle: "Ficha de Recrutamento",
          approved: `${emoji("confirm")} Parabéns {user_mention}! Sua ficha foi **aprovada**. Seja bem-vindo(a) à {faccao_nome}.`,
          rejected: `${emoji("cancel")} Infelizmente sua ficha foi **recusada** desta vez.`,
          logTitle: "Nova ficha de recrutamento",
        },
        dm: {
          ...baseDm,
          enabled: true,
          title: `${emoji("list")} Ficha recebida — {faccao_nome}`,
          description:
            "Olá {user_mention}! Sua ficha foi registrada.\n\n**Nome RP:** {rp_nome}\n**ID:** {rp_id}\n**Recrutador:** {recrutador}\n\nA gerência responde por aqui mesmo.",
        },
      };
    case "FARM":
      return {
        ...base,
        embed: {
          ...base.embed,
          title: `${emoji("product")} Central de Farm — {faccao_nome}`,
          description:
            "Registre suas entregas por aqui. Cada item vale pontos para a **meta semanal** da facção.\n\nO ranking é atualizado em tempo real.",
        },
        button: { label: "Registrar Entrega", emoji: emoji("product"), style: "Secondary" },
        channelPattern: "farm-{rp_id}-{rp_nome}",
        messages: {
          welcome: "Entrega registrada, {user_mention}! `{categoria}` no comprovante.",
          received: `${emoji("confirm")} Entrega validada.`,
          logTitle: "Nova entrega de farm",
        },
        dm: {
          ...baseDm,
          title: `${emoji("product")} Entrega registrada — {faccao_nome}`,
          description: "Olá {user_mention}! Sua entrega de **{categoria}** entrou no placar da meta semanal.",
        },
      };
    case "PONTO":
      return {
        ...base,
        embed: {
          ...base.embed,
          title: `${emoji("logs")} Bate-Ponto — {faccao_nome}`,
          description:
            "Marque sua entrada ao iniciar o serviço e sua saída ao terminar. As horas são somadas automaticamente.",
        },
        button: { label: "Bater Ponto", emoji: emoji("logs"), style: "Primary" },
        channelPattern: "ponto-{username}",
        messages: {
          welcome: "Ponto registrado!",
          clockIn: `${emoji("dotGreen")} Ponto de entrada registrado às **{hora}**.`,
          clockOut: `${emoji("dotRed")} Ponto de saída registrado às **{hora}**. Total: **{categoria}**.`,
          logTitle: "Registro de ponto",
        },
        dm: {
          ...baseDm,
          title: "⏱️ Ponto registrado — {faccao_nome}",
          description: "Olá {user_mention}! Seu ponto foi registrado às **{hora}**.",
        },
      };
    case "BAU":
      return {
        ...base,
        embed: {
          ...base.embed,
          title: `${emojiOr("database", emoji("product"))} Baú da Facção — {faccao_nome}`,
          description:
            "Use os botões abaixo para **depositar** ou **retirar** itens do baú.\n\nToda movimentação é registrada com autor, quantidade e horário. Estoque abaixo do mínimo gera alerta automático para a gerência.",
        },
        button: { label: "Abrir Baú", emoji: emojiOr("database", `${emoji("product")}`), style: "Secondary" },
        channelPattern: "bau-{username}",
        messages: {
          welcome: "Baú aberto, {user_mention}.",
          deposit: `${emoji("download")} **{categoria}** depositado(s) por {user_mention}.`,
          withdraw: `${emoji("upload")} **{categoria}** retirado(s) por {user_mention}.`,
          logTitle: "Movimentação do baú",
        },
        dm: {
          ...baseDm,
          title: `${emoji("product")} Baú — {faccao_nome}`,
          description: "Olá {user_mention}! Sua movimentação de **{categoria}** foi registrada.",
        },
      };
    case "AUSENCIA":
      return {
        ...base,
        embed: {
          ...base.embed,
          title: `${emojiOr("events", emoji("calendar"))} Ausências — {faccao_nome}`,
          description:
            "Vai ficar um tempo fora? Registre sua ausência abaixo para a gerência ficar sabendo.\n\nInforme **data de saída**, **data de retorno** e o **motivo**.",
        },
        button: { label: "Justificar Ausência", emoji: emojiOr("events", `${emoji("calendar")}`), style: "Primary" },
        channelPattern: "ausencia-{username}",
        messages: {
          welcome: "Ausência registrada, {user_mention}.",
          registered: `${emoji("calendar")} Ausência de {user_mention} registrada ({categoria}).`,
          logTitle: "Nova ausência justificada",
        },
        dm: {
          ...baseDm,
          enabled: true,
          title: `${emoji("calendar")} Ausência registrada — {faccao_nome}`,
          description: "Olá {user_mention}! Sua ausência foi registrada: **{categoria}**.",
        },
      };
    case "ENCOMENDAS":
      return {
        ...base,
        embed: {
          ...base.embed,
          title: `${emoji("shop")} Encomendas — {faccao_nome}`,
          description:
            "Monte seu pedido com preço **normal** ou de **parceria**. Ao confirmar, geramos um ticket com o resumo.",
        },
        button: { label: "Fazer Encomenda", emoji: emoji("shop"), style: "Danger" },
        channelPattern: "encomenda-{username}-{protocolo}",
        messages: {
          welcome: "Pedido criado! Protocolo `{protocolo}`.",
          created: `${emoji("product")} Encomenda \`{protocolo}\` registrada com sucesso. Total: **{categoria}**.`,
          logTitle: "Nova encomenda",
        },
        dm: {
          ...baseDm,
          enabled: true,
          title: `${emoji("product")} Encomenda recebida — {faccao_nome}`,
          description:
            "Olá {user_mention}! Seu pedido `{protocolo}` foi registrado.\n**Total:** {categoria}\n\nA entrega é combinada no canal da encomenda.",
        },
      };
  }
}

/** Mescla o JSON salvo com os defaults (campos novos ganham default sem quebrar). */
export function mergePanelConfig(type: PanelType, raw: string | null | undefined): PanelConfig {
  const base = defaultPanelConfig(type);
  if (!raw) return base;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return base;
  }
  if (typeof parsed !== "object" || parsed === null) return base;
  const data = parsed as Partial<PanelConfig>;
  return {
    embed: { ...base.embed, ...(data.embed ?? {}) },
    button: { ...base.button, ...(data.button ?? {}) },
    messages: { ...base.messages, ...(data.messages ?? {}) },
    channelPattern: data.channelPattern || base.channelPattern,
    categories: Array.isArray(data.categories) && data.categories.length > 0 ? data.categories : base.categories,
    products: Array.isArray(data.products) ? data.products : base.products,
    partnerDiscount: typeof data.partnerDiscount === "number" ? data.partnerDiscount : base.partnerDiscount,
    dm: { ...base.dm, ...(data.dm ?? {}) },
  };
}

export async function getPanel(guildId: string, type: PanelType) {
  const existing = await prisma.panel.findUnique({ where: { guildId_type: { guildId, type } } });
  const config = mergePanelConfig(type, existing?.config);
  return { record: existing, config };
}

export async function savePanelConfig(guildId: string, type: PanelType, config: PanelConfig) {
  return prisma.panel.upsert({
    where: { guildId_type: { guildId, type } },
    create: { guildId, type, config: JSON.stringify(config) },
    update: { config: JSON.stringify(config) },
  });
}

/** Lista de mensagens padrão de cada painel (usada pelo /configurar e pelo site). */
export function messageKeys(type: PanelType): string[] {
  return Object.keys(defaultPanelConfig(type).messages);
}
