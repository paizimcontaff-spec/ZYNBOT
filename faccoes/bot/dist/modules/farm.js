"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openFarmDeliver = openFarmDeliver;
exports.handleFarmItemSelect = handleFarmItemSelect;
exports.handleFarmModal = handleFarmModal;
exports.buildRanking = buildRanking;
exports.refreshRanking = refreshRanking;
const discord_js_1 = require("discord.js");
const guild_1 = require("../lib/guild");
const panelTemplate_1 = require("../lib/panelTemplate");
const parseVariables_1 = require("../lib/parseVariables");
const format_1 = require("../lib/format");
const prisma_1 = require("../lib/prisma");
const logging_1 = require("../lib/logging");
async function openFarmDeliver(interaction) {
    if (!interaction.guild)
        return;
    const items = await prisma_1.prisma.farmItem.findMany({
        where: { guildId: interaction.guild.id, active: true },
        orderBy: { name: "asc" },
    });
    if (items.length === 0) {
        return interaction.reply({
            content: "⚠️ Nenhum item de farm cadastrado. A gerência pode adicionar em `/configurar` → Itens de Farm.",
            ephemeral: true,
        });
    }
    const select = new discord_js_1.StringSelectMenuBuilder()
        .setCustomId("farm:item")
        .setPlaceholder("Escolha o item entregue")
        .addOptions(items.slice(0, 25).map((item) => ({
        label: item.name.slice(0, 100),
        value: item.id,
        emoji: item.emoji ?? undefined,
        description: `${item.pointsPerUnit} ponto(s) por ${item.unit}`.slice(0, 100),
    })));
    await interaction.reply({
        content: "Selecione o item que você entregou:",
        components: [new discord_js_1.ActionRowBuilder().addComponents(select)],
        ephemeral: true,
    });
}
async function handleFarmItemSelect(interaction) {
    const itemId = interaction.values[0];
    if (!itemId)
        return;
    const item = await prisma_1.prisma.farmItem.findUnique({ where: { id: itemId } });
    if (!item)
        return interaction.reply({ content: "Item não encontrado.", ephemeral: true });
    const modal = new discord_js_1.ModalBuilder().setCustomId(`farm:deliver:modal:${item.id}`).setTitle(`Entrega — ${item.name}`);
    modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder()
        .setCustomId("quantity")
        .setLabel(`Quantidade (${item.unit})`)
        .setStyle(discord_js_1.TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(10)
        .setPlaceholder("ex: 250")), new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder()
        .setCustomId("proof")
        .setLabel("Link do comprovante (opcional)")
        .setStyle(discord_js_1.TextInputStyle.Short)
        .setRequired(false)
        .setMaxLength(400)
        .setPlaceholder("https://imgur.com/...")));
    await interaction.showModal(modal);
}
async function handleFarmModal(interaction) {
    if (!interaction.guild)
        return;
    await interaction.deferReply({ ephemeral: true });
    const parts = interaction.customId.split(":");
    const itemId = parts[3];
    if (!itemId)
        return interaction.editReply({ content: "Item inválido." });
    const item = await prisma_1.prisma.farmItem.findUnique({ where: { id: itemId } });
    if (!item)
        return interaction.editReply({ content: "Item não encontrado." });
    const raw = interaction.fields.getTextInputValue("quantity").replace(/[^\d]/g, "");
    const quantity = Number.parseInt(raw, 10);
    if (!Number.isFinite(quantity) || quantity <= 0) {
        return interaction.editReply({ content: "Quantidade inválida. Use apenas números." });
    }
    const proof = interaction.fields.getTextInputValue("proof").trim();
    const guild = interaction.guild;
    const cfg = await (0, guild_1.ensureGuild)(guild);
    const { config } = await (0, panelTemplate_1.getPanel)(guild.id, "FARM");
    const points = quantity * item.pointsPerUnit;
    await prisma_1.prisma.farmEntry.create({
        data: {
            guildId: guild.id,
            userId: interaction.user.id,
            itemId: item.id,
            quantity,
            points,
            proofUrl: proof || null,
            weekKey: (0, format_1.weekKey)(),
        },
    });
    await prisma_1.prisma.member.upsert({
        where: { guildId_userId: { guildId: guild.id, userId: interaction.user.id } },
        create: { guildId: guild.id, userId: interaction.user.id, totalPoints: points },
        update: { totalPoints: { increment: points } },
    });
    const week = (0, format_1.weekKey)();
    const totals = await prisma_1.prisma.farmEntry.aggregate({
        where: { guildId: guild.id, weekKey: week },
        _sum: { points: true },
    });
    const total = totals._sum.points ?? 0;
    const ctx = (0, guild_1.guildContext)(guild, cfg, {
        ...(0, guild_1.memberContext)(interaction.member),
        categoria: `${quantity} ${item.unit} de ${item.name}`,
    });
    await interaction.editReply({
        content: (0, parseVariables_1.parseVariables)(config.messages.welcome ?? "", ctx) + `\n**+${points} pontos** · Meta semanal: ${total}/${cfg.weeklyGoalPoints}`,
    });
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0x57f287)
        .setTitle((0, parseVariables_1.parseVariables)(config.messages.logTitle ?? "Nova entrega de farm", ctx))
        .addFields({ name: "Membro", value: `${interaction.user}`, inline: true }, { name: "Item", value: item.name, inline: true }, { name: "Quantidade", value: `${quantity} ${item.unit}`, inline: true }, { name: "Pontos", value: `+${points}`, inline: true }, { name: "Comprovante", value: proof || "não informado" }, { name: "Progresso da meta", value: (0, format_1.progressBar)(total, cfg.weeklyGoalPoints) })
        .setTimestamp();
    await (0, logging_1.sendLog)(interaction.client, cfg.farmLogChannelId ?? cfg.logChannelId, { embeds: [embed] });
    if (cfg.rankingChannelId) {
        await refreshRanking(interaction.client, guild.id, cfg.rankingChannelId, cfg.factionName, cfg.weeklyGoalPoints);
    }
}
/** Ranking semanal em tempo real (top 10) + progresso da meta. */
async function buildRanking(guildId, factionName, goal, week = (0, format_1.weekKey)()) {
    const grouped = await prisma_1.prisma.farmEntry.groupBy({
        by: ["userId"],
        where: { guildId, weekKey: week },
        _sum: { points: true },
        orderBy: { _sum: { points: "desc" } },
        take: 10,
    });
    const total = grouped.reduce((acc, row) => acc + (row._sum.points ?? 0), 0);
    const medals = ["🥇", "🥈", "🥉"];
    const lines = grouped.map((row, index) => {
        const medal = medals[index] ?? `**${index + 1}.**`;
        return `${medal} <@${row.userId}> — **${row._sum.points ?? 0}** pts`;
    });
    return new discord_js_1.EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`🏆 Ranking de Farm — ${factionName}`)
        .setDescription(lines.length ? lines.join("\n") : "_Nenhuma entrega registrada nesta semana ainda._")
        .addFields({ name: `Meta da semana (${week})`, value: `${(0, format_1.progressBar)(total, goal)}\n**${total}** / ${goal} pts` })
        .setTimestamp();
}
async function refreshRanking(client, guildId, channelId, factionName, goal) {
    const embed = await buildRanking(guildId, factionName, goal);
    await (0, logging_1.sendLog)(client, channelId, { embeds: [embed] });
}
//# sourceMappingURL=farm.js.map