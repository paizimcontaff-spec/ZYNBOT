"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PANEL_LABELS = exports.PANEL_TYPES = void 0;
exports.defaultPanelConfig = defaultPanelConfig;
exports.mergePanelConfig = mergePanelConfig;
exports.getPanel = getPanel;
exports.savePanelConfig = savePanelConfig;
exports.messageKeys = messageKeys;
const prisma_1 = require("./prisma");
exports.PANEL_TYPES = ["TICKETS", "SET", "FARM", "PONTO", "ENCOMENDAS"];
exports.PANEL_LABELS = {
    TICKETS: "Tickets",
    SET: "Pedir Set",
    FARM: "Farm",
    PONTO: "Bate-Ponto",
    ENCOMENDAS: "Encomendas",
};
/** Config usado quando a guild ainda não customizou nada. */
function defaultPanelConfig(type) {
    const base = {
        embed: {
            title: "",
            description: "",
            colorHex: "#5865F2",
            bannerUrl: "",
            thumbnailUrl: "",
            footerText: "{faccao_nome} • {guild_name}",
        },
        button: { label: "Abrir", emoji: "🎫", style: "Primary" },
        messages: {},
        channelPattern: "ticket-{username}",
        categories: [],
        products: [],
        partnerDiscount: 20,
    };
    switch (type) {
        case "TICKETS":
            return {
                ...base,
                embed: {
                    ...base.embed,
                    title: "🎫 Central de Atendimento — {faccao_nome}",
                    description: "Precisa falar com a facção? Abra um ticket abaixo e nossa equipe responde o mais rápido possível.\n\n**Tempo médio de resposta:** até 15 minutos.",
                },
                button: { label: "Abrir Ticket", emoji: "🎫", style: "Primary" },
                channelPattern: "ticket-{username}-{protocolo}",
                categories: [
                    { label: "Suporte", emoji: "🛠️", value: "suporte" },
                    { label: "Denúncias", emoji: "🚨", value: "denuncias" },
                    { label: "Parcerias", emoji: "🤝", value: "parcerias" },
                    { label: "Encomendas", emoji: "📦", value: "encomendas" },
                ],
                messages: {
                    welcome: "Olá {user_mention}! Seu ticket de **{categoria}** foi aberto.\n**Protocolo:** `{protocolo}`\n\nDescreva sua solicitação com calma que já já alguém assume.",
                    claimed: "👤 O ticket foi assumido por {user_mention}.",
                    addedMember: "➕ {user_mention} foi adicionado ao ticket.",
                    notified: "📨 O solicitante foi notificado por DM.",
                    closed: "🔒 Ticket `{protocolo}` encerrado por {user_mention}. Transcrição enviada para os logs.",
                    logTitle: "Ticket encerrado",
                },
            };
        case "SET":
            return {
                ...base,
                embed: {
                    ...base.embed,
                    title: "📋 Recrutamento Aberto — {faccao_nome}",
                    description: "Quer entrar para a facção? Clique no botão abaixo e preencha sua ficha.\n\nNossa gerência avalia todas as inscrições.",
                },
                button: { label: "Pedir Set", emoji: "📋", style: "Success" },
                channelPattern: "farm-{rp_id}-{rp_nome}",
                messages: {
                    welcome: "Ficha recebida! Aguarde a avaliação da gerência.",
                    modalTitle: "Ficha de Recrutamento",
                    approved: "✅ Parabéns {user_mention}! Sua ficha foi **aprovada**. Seja bem-vindo(a) à {faccao_nome}.",
                    rejected: "❌ Infelizmente sua ficha foi **recusada** desta vez.",
                    logTitle: "Nova ficha de recrutamento",
                },
            };
        case "FARM":
            return {
                ...base,
                embed: {
                    ...base.embed,
                    title: "🌾 Central de Farm — {faccao_nome}",
                    description: "Registre suas entregas por aqui. Cada item vale pontos para a **meta semanal** da facção.\n\nO ranking é atualizado em tempo real.",
                },
                button: { label: "Registrar Entrega", emoji: "🌾", style: "Secondary" },
                channelPattern: "farm-{rp_id}-{rp_nome}",
                messages: {
                    welcome: "Entrega registrada, {user_mention}! `{categoria}` no comprovante.",
                    received: "✅ Entrega validada.",
                    logTitle: "Nova entrega de farm",
                },
            };
        case "PONTO":
            return {
                ...base,
                embed: {
                    ...base.embed,
                    title: "⏱️ Bate-Ponto — {faccao_nome}",
                    description: "Marque sua entrada ao iniciar o serviço e sua saída ao terminar. As horas são somadas automaticamente.",
                },
                button: { label: "Bater Ponto", emoji: "⏱️", style: "Primary" },
                channelPattern: "ponto-{username}",
                messages: {
                    welcome: "Ponto registrado!",
                    clockIn: "🟢 Ponto de entrada registrado às **{hora}**.",
                    clockOut: "🔴 Ponto de saída registrado às **{hora}**. Total: **{categoria}**.",
                    logTitle: "Registro de ponto",
                },
            };
        case "ENCOMENDAS":
            return {
                ...base,
                embed: {
                    ...base.embed,
                    title: "📦 Encomendas — {faccao_nome}",
                    description: "Monte seu pedido com preço **normal** ou de **parceria**. Ao confirmar, geramos um ticket com o resumo.",
                },
                button: { label: "Fazer Encomenda", emoji: "📦", style: "Danger" },
                channelPattern: "encomenda-{username}-{protocolo}",
                messages: {
                    welcome: "Pedido criado! Protocolo `{protocolo}`.",
                    created: "📦 Encomenda `{protocolo}` registrada com sucesso. Total: **{categoria}**.",
                    logTitle: "Nova encomenda",
                },
            };
    }
}
/** Mescla o JSON salvo com os defaults (campos novos ganham default sem quebrar). */
function mergePanelConfig(type, raw) {
    const base = defaultPanelConfig(type);
    if (!raw)
        return base;
    let parsed;
    try {
        parsed = JSON.parse(raw);
    }
    catch {
        return base;
    }
    if (typeof parsed !== "object" || parsed === null)
        return base;
    const data = parsed;
    return {
        embed: { ...base.embed, ...(data.embed ?? {}) },
        button: { ...base.button, ...(data.button ?? {}) },
        messages: { ...base.messages, ...(data.messages ?? {}) },
        channelPattern: data.channelPattern || base.channelPattern,
        categories: Array.isArray(data.categories) && data.categories.length > 0 ? data.categories : base.categories,
        products: Array.isArray(data.products) ? data.products : base.products,
        partnerDiscount: typeof data.partnerDiscount === "number" ? data.partnerDiscount : base.partnerDiscount,
    };
}
async function getPanel(guildId, type) {
    const existing = await prisma_1.prisma.panel.findUnique({ where: { guildId_type: { guildId, type } } });
    const config = mergePanelConfig(type, existing?.config);
    return { record: existing, config };
}
async function savePanelConfig(guildId, type, config) {
    return prisma_1.prisma.panel.upsert({
        where: { guildId_type: { guildId, type } },
        create: { guildId, type, config: JSON.stringify(config) },
        update: { config: JSON.stringify(config) },
    });
}
/** Lista de mensagens padrão de cada painel (usada pelo /configurar e pelo site). */
function messageKeys(type) {
    return Object.keys(defaultPanelConfig(type).messages);
}
//# sourceMappingURL=panelTemplate.js.map