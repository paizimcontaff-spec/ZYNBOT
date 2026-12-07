"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openOrderMode = openOrderMode;
exports.handleOrderModeSelect = handleOrderModeSelect;
exports.handleOrderModal = handleOrderModal;
exports.handleOrderAction = handleOrderAction;
const discord_js_1 = require("discord.js");
const guild_1 = require("../lib/guild");
const panelTemplate_1 = require("../lib/panelTemplate");
const parseVariables_1 = require("../lib/parseVariables");
const format_1 = require("../lib/format");
const prisma_1 = require("../lib/prisma");
const logging_1 = require("../lib/logging");
async function openOrderMode(interaction) {
    const select = new discord_js_1.StringSelectMenuBuilder()
        .setCustomId("order:mode")
        .setPlaceholder("Tipo de cliente")
        .addOptions({ label: "Cliente normal", value: "normal", emoji: "🙋", description: "Tabela de preço cheia" }, { label: "Parceria", value: "parceria", emoji: "🤝", description: "Preço com desconto de parceria" });
    await interaction.reply({
        content: "Você é cliente normal ou de parceria?",
        components: [new discord_js_1.ActionRowBuilder().addComponents(select)],
        ephemeral: true,
    });
}
async function handleOrderModeSelect(interaction) {
    const mode = interaction.values[0] === "parceria" ? "parceria" : "normal";
    if (!interaction.guild)
        return;
    const { config } = await (0, panelTemplate_1.getPanel)(interaction.guild.id, "ENCOMENDAS");
    const catalog = (config.products ?? [])
        .slice(0, 15)
        .map((p) => `• ${p.name} — ${(0, format_1.formatBRL)(p.priceCents)}`)
        .join("\n");
    const modal = new discord_js_1.ModalBuilder()
        .setCustomId(`order:modal:${mode}`)
        .setTitle(mode === "parceria" ? "Encomenda — Parceria" : "Encomenda — Preço normal");
    modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder()
        .setCustomId("items")
        .setLabel("Itens (um por linha: nome x quantidade)")
        .setStyle(discord_js_1.TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(1000)
        .setPlaceholder("ex:\nmochila x2\nradio x1")), new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder()
        .setCustomId("notes")
        .setLabel("Observações (opcional)")
        .setStyle(discord_js_1.TextInputStyle.Short)
        .setRequired(false)
        .setMaxLength(300)));
    await interaction.showModal(modal);
    if (catalog) {
        await interaction
            .followUp({ content: `**Catálogo:**\n${catalog}`, ephemeral: true })
            .catch(() => null);
    }
}
async function handleOrderModal(interaction) {
    if (!interaction.guild)
        return;
    await interaction.deferReply({ ephemeral: true });
    const mode = interaction.customId.split(":")[2] === "parceria" ? "parceria" : "normal";
    const guild = interaction.guild;
    const cfg = await (0, guild_1.ensureGuild)(guild);
    const { config } = await (0, panelTemplate_1.getPanel)(guild.id, "ENCOMENDAS");
    const discount = Math.max(0, Math.min(100, config.partnerDiscount ?? 20));
    const multiplier = mode === "parceria" ? (100 - discount) / 100 : 1;
    const raw = interaction.fields.getTextInputValue("items");
    const notes = interaction.fields.getTextInputValue("notes").trim();
    const lines = raw
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
        const match = line.match(/^(.*?)\s*[xX*]\s*(\d{1,5})$/);
        const name = (match?.[1] ?? line).trim();
        const quantity = match ? Number.parseInt(match[2] ?? "1", 10) : 1;
        const product = (config.products ?? []).find((p) => p.name.toLowerCase() === name.toLowerCase());
        const unitPrice = Math.round((product?.priceCents ?? 0) * multiplier);
        return { name, quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1, unitPrice };
    });
    if (lines.length === 0) {
        return interaction.editReply({ content: "Nenhum item válido informado." });
    }
    const totalCents = lines.reduce((acc, l) => acc + l.unitPrice * l.quantity, 0);
    const orderProtocol = (0, format_1.protocol)();
    const ctx = (0, guild_1.guildContext)(guild, cfg, {
        ...(0, guild_1.memberContext)(interaction.member),
        protocolo: orderProtocol,
        categoria: (0, format_1.formatBRL)(totalCents),
    });
    const pattern = config.channelPattern || "encomenda-{username}-{protocolo}";
    const channelName = (0, format_1.slugifyChannelName)((0, parseVariables_1.parseVariables)(pattern, ctx)) || `encomenda-${orderProtocol.toLowerCase()}`;
    const channel = await guild.channels.create({
        name: channelName,
        type: discord_js_1.ChannelType.GuildText,
        parent: cfg.ticketCategoryId ?? undefined,
        topic: `Encomenda ${orderProtocol} • ${mode === "parceria" ? "parceria" : "normal"} • ${(0, format_1.formatBRL)(totalCents)}`,
        permissionOverwrites: [
            { id: guild.roles.everyone.id, deny: [discord_js_1.PermissionFlagsBits.ViewChannel] },
            { id: interaction.user.id, allow: [discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages, discord_js_1.PermissionFlagsBits.ReadMessageHistory] },
            { id: interaction.client.user.id, allow: [discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages] },
            ...(cfg.managerRoleId
                ? [{ id: cfg.managerRoleId, allow: [discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages] }]
                : []),
        ],
    });
    const order = await prisma_1.prisma.order.create({
        data: {
            guildId: guild.id,
            userId: interaction.user.id,
            protocol: orderProtocol,
            items: JSON.stringify(lines),
            partnership: mode === "parceria",
            totalCents,
            summary: notes || null,
            channelId: channel.id,
            status: "QUOTED",
        },
    });
    const itemLines = lines
        .map((l) => `• **${l.name}** × ${l.quantity} — ${l.unitPrice > 0 ? (0, format_1.formatBRL)(l.unitPrice * l.quantity) : "a combinar"}`)
        .join("\n");
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(mode === "parceria" ? 0x57f287 : 0x5865f2)
        .setTitle(`📦 Encomenda ${order.protocol}`)
        .setDescription(itemLines)
        .addFields({ name: "Cliente", value: `${interaction.user}`, inline: true }, { name: "Tipo", value: mode === "parceria" ? `Parceria (−${discount}%)` : "Normal", inline: true }, { name: "Total", value: `**${(0, format_1.formatBRL)(totalCents)}**`, inline: true })
        .setTimestamp();
    if (notes)
        embed.addFields({ name: "Observações", value: notes.slice(0, 1024) });
    await channel.send({
        content: `${interaction.user}`,
        embeds: [embed],
        components: [
            new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(`order:done:${order.id}`).setLabel("Marcar como Entregue").setEmoji("✅").setStyle(discord_js_1.ButtonStyle.Success), new discord_js_1.ButtonBuilder().setCustomId(`order:cancel:${order.id}`).setLabel("Cancelar").setEmoji("✖️").setStyle(discord_js_1.ButtonStyle.Danger)),
        ],
    });
    await interaction.editReply({ content: (0, parseVariables_1.parseVariables)(config.messages.created ?? "", ctx) });
    await (0, logging_1.sendLog)(interaction.client, cfg.logChannelId, { embeds: [embed] });
}
async function handleOrderAction(interaction, action) {
    const id = interaction.customId.split(":")[2];
    if (!id)
        return;
    const order = await prisma_1.prisma.order.findUnique({ where: { id } });
    if (!order)
        return interaction.reply({ content: "Encomenda não encontrada.", ephemeral: true });
    await prisma_1.prisma.order.update({
        where: { id },
        data: { status: action === "done" ? "DONE" : "CANCELLED" },
    });
    await interaction.reply({
        content: action === "done" ? "✅ Encomenda marcada como entregue." : "✖️ Encomenda cancelada.",
    });
    if (action === "cancel" && interaction.channel && interaction.channel.type === discord_js_1.ChannelType.GuildText) {
        await interaction.channel.permissionOverwrites
            .edit(interaction.guild?.roles.everyone.id ?? "", { ViewChannel: false })
            .catch(() => null);
    }
}
//# sourceMappingURL=encomendas.js.map