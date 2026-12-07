import { EmbedBuilder, type ButtonInteraction, type GuildMember } from "discord.js";
import { ensureGuild, guildContext, memberContext } from "../lib/guild";
import { getPanel } from "../lib/panelTemplate";
import { formatMinutes } from "../lib/format";
import { parseVariables } from "../lib/parseVariables";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { emoji } from "../lib/emojis";

export async function clockIn(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const open = await prisma.shift.findFirst({
    where: { guildId: interaction.guild.id, userId: interaction.user.id, endedAt: null },
  });
  if (open) {
    return interaction.editReply({
      content: `⏱️ Você já tem um ponto aberto desde <t:${Math.floor(open.startedAt.getTime() / 1000)}:t>. Use **Bater Ponto** novamente para encerrar.`,
    });
  }

  const shift = await prisma.shift.create({
    data: { guildId: interaction.guild.id, userId: interaction.user.id },
  });

  const cfg = await ensureGuild(interaction.guild);
  const { config } = await getPanel(interaction.guild.id, "PONTO");
  const ctx = guildContext(interaction.guild, cfg, memberContext(interaction.member as GuildMember));

  await interaction.editReply({ content: parseVariables(config.messages.clockIn ?? "", ctx) });

  await sendLog(interaction.client, cfg.logChannelId, {
    embeds: [
      new EmbedBuilder()
        .setColor(0x57f287)
        .setDescription(`${emoji("dotGreen")} ${interaction.user} entrou em serviço (<t:${Math.floor(shift.startedAt.getTime() / 1000)}:t>).`)
        .setTimestamp(),
    ],
  });
}

export async function clockOut(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const open = await prisma.shift.findFirst({
    where: { guildId: interaction.guild.id, userId: interaction.user.id, endedAt: null },
    orderBy: { startedAt: "desc" },
  });
  if (!open) {
    return interaction.editReply({ content: "⏱️ Você não tem nenhum ponto aberto. Use **Bater Ponto** para iniciar." });
  }

  const endedAt = new Date();
  const minutes = Math.max(1, Math.round((endedAt.getTime() - open.startedAt.getTime()) / 60000));

  await prisma.shift.update({ where: { id: open.id }, data: { endedAt, minutes } });

  const startOfWeek = new Date();
  startOfWeek.setHours(0, 0, 0, 0);
  startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());

  const weekly = await prisma.shift.aggregate({
    where: { guildId: interaction.guild.id, userId: interaction.user.id, startedAt: { gte: startOfWeek }, endedAt: { not: null } },
    _sum: { minutes: true },
  });

  const cfg = await ensureGuild(interaction.guild);
  const { config } = await getPanel(interaction.guild.id, "PONTO");
  const ctx = guildContext(interaction.guild, cfg, {
    ...memberContext(interaction.member as GuildMember),
    categoria: formatMinutes(minutes),
  });

  await interaction.editReply({
    content: `${parseVariables(config.messages.clockOut ?? "", ctx)}\n**Total da semana:** ${formatMinutes(weekly._sum.minutes ?? 0)}`,
  });

  await sendLog(interaction.client, cfg.logChannelId, {
    embeds: [
      new EmbedBuilder()
        .setColor(0xed4245)
        .setDescription(
          `${emoji("dotRed")} ${interaction.user} saiu de serviço.\n**Turno:** ${formatMinutes(minutes)}\n**Semana:** ${formatMinutes(weekly._sum.minutes ?? 0)}`,
        )
        .setTimestamp(),
    ],
  });
}

/** Alterna entre entrada e saída usando um único botão de painel. */
export async function togglePonto(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  const open = await prisma.shift.findFirst({
    where: { guildId: interaction.guild.id, userId: interaction.user.id, endedAt: null },
  });
  return open ? clockOut(interaction) : clockIn(interaction);
}
