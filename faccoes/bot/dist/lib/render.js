"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseColor = parseColor;
exports.parseEmoji = parseEmoji;
exports.toButtonStyle = toButtonStyle;
exports.isValidUrl = isValidUrl;
exports.buildEmbed = buildEmbed;
exports.buildPanelButton = buildPanelButton;
exports.buildContainerPanel = buildContainerPanel;
exports.panelCustomId = panelCustomId;
const discord_js_1 = require("discord.js");
const parseVariables_1 = require("./parseVariables");
/** Converte #RRGGBB / RRGGBB / 0xRRGGBB em número, com fallback seguro. */
function parseColor(input, fallback = 0x5865f2) {
    if (!input)
        return fallback;
    const cleaned = input.trim().replace(/^#/, "").replace(/^0x/i, "");
    if (!/^[0-9a-fA-F]{6}$/.test(cleaned))
        return fallback;
    return parseInt(cleaned, 16);
}
/** Aceita unicode, <:nome:id> e <a:nome:id>. Devolve undefined se vazio. */
function parseEmoji(input) {
    if (!input)
        return undefined;
    const value = input.trim();
    if (!value)
        return undefined;
    if (/^<a?:[a-zA-Z0-9_]{2,32}:\d{15,25}>$/.test(value))
        return value;
    // unicode (até 8 code units cobre emoji composto)
    return Array.from(value).length <= 8 ? value : undefined;
}
const STYLES = {
    Primary: discord_js_1.ButtonStyle.Primary,
    Secondary: discord_js_1.ButtonStyle.Secondary,
    Success: discord_js_1.ButtonStyle.Success,
    Danger: discord_js_1.ButtonStyle.Danger,
};
function toButtonStyle(name) {
    if (name && name in STYLES)
        return STYLES[name];
    return discord_js_1.ButtonStyle.Primary;
}
function isValidUrl(value) {
    if (!value)
        return false;
    try {
        const url = new URL(value);
        return url.protocol === "https:" || url.protocol === "http:";
    }
    catch {
        return false;
    }
}
/** Monta o Embed já com variáveis resolvidas e campos inválidos descartados. */
function buildEmbed(config, ctx, guildFallback) {
    const embed = new discord_js_1.EmbedBuilder()
        .setTitle((0, parseVariables_1.parseVariables)(config.embed.title, ctx).slice(0, 256) || "Painel")
        .setDescription((0, parseVariables_1.parseVariables)(config.embed.description, ctx).slice(0, 4000) || "​")
        .setColor(parseColor(config.embed.colorHex));
    const banner = (0, parseVariables_1.parseVariables)(config.embed.bannerUrl, ctx);
    if (isValidUrl(banner))
        embed.setImage(banner);
    const thumb = (0, parseVariables_1.parseVariables)(config.embed.thumbnailUrl, ctx) || guildFallback.iconUrl || "";
    if (isValidUrl(thumb))
        embed.setThumbnail(thumb);
    const footer = (0, parseVariables_1.parseVariables)(config.embed.footerText, ctx);
    if (footer)
        embed.setFooter({ text: footer.slice(0, 2048) });
    return embed;
}
function buildPanelButton(config, customId) {
    const button = new discord_js_1.ButtonBuilder()
        .setCustomId(customId)
        .setLabel(config.button.label.slice(0, 80) || "Abrir")
        .setStyle(toButtonStyle(config.button.style));
    const emoji = parseEmoji(config.button.emoji);
    if (emoji)
        button.setEmoji(emoji);
    return button;
}
/**
 * Componentes V2 (opt-in): um Container com acento, textos e o botão.
 * Discord exige a flag IsComponentsV2 e proíbe embeds junto — por isso os dois
 * caminhos são mutuamente exclusivos.
 */
function buildContainerPanel(config, ctx, customId) {
    const title = (0, parseVariables_1.parseVariables)(config.embed.title, ctx).slice(0, 256) || "Painel";
    const description = (0, parseVariables_1.parseVariables)(config.embed.description, ctx).slice(0, 4000) || "​";
    const container = new discord_js_1.ContainerBuilder().setAccentColor(parseColor(config.embed.colorHex));
    container.addTextDisplayComponents(new discord_js_1.TextDisplayBuilder().setContent(`## ${title}`));
    container.addTextDisplayComponents(new discord_js_1.TextDisplayBuilder().setContent(description));
    container.addSeparatorComponents(new discord_js_1.SeparatorBuilder().setDivider(true));
    const footer = (0, parseVariables_1.parseVariables)(config.embed.footerText, ctx);
    if (footer)
        container.addTextDisplayComponents(new discord_js_1.TextDisplayBuilder().setContent(`-# ${footer.slice(0, 256)}`));
    container.addActionRowComponents(new discord_js_1.ActionRowBuilder().addComponents(buildPanelButton(config, customId)));
    return container;
}
function panelCustomId(type) {
    return `panel:${type.toLowerCase()}`;
}
//# sourceMappingURL=render.js.map