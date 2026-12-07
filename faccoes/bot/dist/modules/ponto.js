"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clockIn = clockIn;
exports.clockOut = clockOut;
exports.togglePonto = togglePonto;
const discord_js_1 = require("discord.js");
const guild_1 = require("../lib/guild");
const panelTemplate_1 = require("../lib/panelTemplate");
const format_1 = require("../lib/format");
const parseVariables_1 = require("../lib/parseVariables");
const prisma_1 = require("../lib/prisma");
const logging_1 = require("../lib/logging");
async function clockIn(interaction) {
    if (!interaction.guild)
        return;
    await interaction.deferReply({ ephemeral: true });
    const open = await prisma_1.prisma.shift.findFirst({
        where: { guildId: interaction.guild.id, userId: interaction.user.id, endedAt: null },
    });
    if (open) {
        return interaction.editReply({
            content: `⏱️ Você já tem um ponto aberto desde <t:${Math.floor(open.startedAt.getTime() / 1000)}:t>. Use **Bater Ponto** novamente para encerrar.`,
        });
    }
    const shift = await prisma_1.prisma.shift.create({
        data: { guildId: interaction.guild.id, userId: interaction.user.id },
    });
    const cfg = await (0, guild_1.ensureGuild)(interaction.guild);
    const { config } = await (0, panelTemplate_1.getPanel)(interaction.guild.id, "PONTO");
    const ctx = (0, guild_1.guildContext)(interaction.guild, cfg, (0, guild_1.memberContext)(interaction.member));
    await interaction.editReply({ content: (0, parseVariables_1.parseVariables)(config.messages.clockIn ?? "", ctx) });
    await (0, logging_1.sendLog)(interaction.client, cfg.logChannelId, {
        embeds: [
            new discord_js_1.EmbedBuilder()
                .setColor(0x57f287)
                .setDescription(`🟢 ${interaction.user} entrou em serviço (<t:${Math.floor(shift.startedAt.getTime() / 1000)}:t>).`)
                .setTimestamp(),
        ],
    });
}
async function clockOut(interaction) {
    if (!interaction.guild)
        return;
    await interaction.deferReply({ ephemeral: true });
    const open = await prisma_1.prisma.shift.findFirst({
        where: { guildId: interaction.guild.id, userId: interaction.user.id, endedAt: null },
        orderBy: { startedAt: "desc" },
    });
    if (!open) {
        return interaction.editReply({ content: "⏱️ Você não tem nenhum ponto aberto. Use **Bater Ponto** para iniciar." });
    }
    const endedAt = new Date();
    const minutes = Math.max(1, Math.round((endedAt.getTime() - open.startedAt.getTime()) / 60000));
    await prisma_1.prisma.shift.update({ where: { id: open.id }, data: { endedAt, minutes } });
    const startOfWeek = new Date();
    startOfWeek.setHours(0, 0, 0, 0);
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    const weekly = await prisma_1.prisma.shift.aggregate({
        where: { guildId: interaction.guild.id, userId: interaction.user.id, startedAt: { gte: startOfWeek }, endedAt: { not: null } },
        _sum: { minutes: true },
    });
    const cfg = await (0, guild_1.ensureGuild)(interaction.guild);
    const { config } = await (0, panelTemplate_1.getPanel)(interaction.guild.id, "PONTO");
    const ctx = (0, guild_1.guildContext)(interaction.guild, cfg, {
        ...(0, guild_1.memberContext)(interaction.member),
        categoria: (0, format_1.formatMinutes)(minutes),
    });
    await interaction.editReply({
        content: `${(0, parseVariables_1.parseVariables)(config.messages.clockOut ?? "", ctx)}\n**Total da semana:** ${(0, format_1.formatMinutes)(weekly._sum.minutes ?? 0)}`,
    });
    await (0, logging_1.sendLog)(interaction.client, cfg.logChannelId, {
        embeds: [
            new discord_js_1.EmbedBuilder()
                .setColor(0xed4245)
                .setDescription(`🔴 ${interaction.user} saiu de serviço.\n**Turno:** ${(0, format_1.formatMinutes)(minutes)}\n**Semana:** ${(0, format_1.formatMinutes)(weekly._sum.minutes ?? 0)}`)
                .setTimestamp(),
        ],
    });
}
/** Alterna entre entrada e saída usando um único botão de painel. */
async function togglePonto(interaction) {
    if (!interaction.guild)
        return;
    const open = await prisma_1.prisma.shift.findFirst({
        where: { guildId: interaction.guild.id, userId: interaction.user.id, endedAt: null },
    });
    return open ? clockOut(interaction) : clockIn(interaction);
}
//# sourceMappingURL=ponto.js.map