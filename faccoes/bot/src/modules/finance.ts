import { EmbedBuilder, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import type { Guild } from "@prisma/client";
import { ensureGuild } from "../lib/guild";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { requireAccess } from "../lib/permissions";
import { factionEmbed, fieldValue, money, parseMoneyToCents } from "../lib/ui";
import { emoji } from "../lib/emojis";

export async function cashSummary(guildId: string) {
  const [income, expense, entries] = await Promise.all([
    prisma.cashEntry.aggregate({ where: { guildId, kind: { in: ["IN", "LAVAGEM"] } }, _sum: { amountCents: true } }),
    prisma.cashEntry.aggregate({ where: { guildId, kind: "OUT" }, _sum: { amountCents: true } }),
    prisma.cashEntry.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const totalIn = income._sum.amountCents ?? 0;
  const totalOut = expense._sum.amountCents ?? 0;
  return { totalIn, totalOut, balance: totalIn - totalOut, entries };
}

/** Registra uma movimentação no caixa da facção. */
export async function recordCash(params: {
  guildId: string;
  kind: "IN" | "OUT" | "LAVAGEM";
  amountCents: number;
  reason: string;
  userId?: string | null;
}) {
  return prisma.cashEntry.create({
    data: {
      guildId: params.guildId,
      kind: params.kind,
      amountCents: Math.max(0, Math.round(params.amountCents)),
      reason: params.reason,
      userId: params.userId ?? null,
    },
  });
}

export function cashEmbed(guild: { name: string }, cfg: Guild, data: Awaited<ReturnType<typeof cashSummary>>) {
  const embed = factionEmbed(guild, cfg, {
    title: `${emoji("money")} Caixa — ${cfg.factionName}`,
    color: data.balance >= 0 ? "success" : "danger",
  });

  embed.addFields(
    { name: "Saldo atual", value: `**${money(data.balance)}**`, inline: true },
    { name: "Entradas", value: money(data.totalIn), inline: true },
    { name: "Saídas", value: money(data.totalOut), inline: true },
  );

  embed.addFields({
    name: "Últimas movimentações",
    value: fieldValue(
      data.entries.map((entry) => {
        const icon = entry.kind === "OUT" ? `${emoji("dotRed")}` : entry.kind === "LAVAGEM" ? `${emoji("wash")}` : `${emoji("dotGreen")}`;
        const sign = entry.kind === "OUT" ? "-" : "+";
        return `${icon} ${sign}${money(entry.amountCents)} — ${entry.reason ?? "sem motivo"} (<@${entry.userId ?? "0"}>)`;
      }),
    ),
  });

  return embed;
}

export async function executeCaixa(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  const data = await cashSummary(interaction.guild.id);
  return interaction.editReply({ embeds: [cashEmbed(interaction.guild, cfg, data)] });
}

/** /caixa-add e /caixa-rem */
export async function executeCashChange(interaction: ChatInputCommandInteraction, kind: "IN" | "OUT") {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "manager", "movimentar o caixa"))) return;

  const cents = parseMoneyToCents(interaction.options.getString("valor", true));
  if (cents === null || cents <= 0) {
    return interaction.editReply({ embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("warning")} Valor inválido`, description: "Use por exemplo `1500`, `1.500,00` ou `1500.50`.", color: "danger" })] });
  }

  const reason = interaction.options.getString("motivo")?.trim() || (kind === "IN" ? "entrada manual" : "saída manual");

  await recordCash({
    guildId: interaction.guild.id,
    kind,
    amountCents: cents,
    reason,
    userId: interaction.user.id,
  });

  const data = await cashSummary(interaction.guild.id);

  const embed = new EmbedBuilder()
    .setColor(kind === "IN" ? 0x57f287 : 0xed4245)
    .setTitle(kind === "IN" ? `${emoji("money")} Entrada no caixa` : `${emoji("money")} Saída do caixa`)
    .addFields(
      { name: "Valor", value: money(cents), inline: true },
      { name: "Saldo agora", value: money(data.balance), inline: true },
      { name: "Responsável", value: `${interaction.user}`, inline: true },
      { name: "Motivo", value: reason },
    )
    .setFooter({ text: cfg.factionName })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.cashLogChannelId ?? cfg.logChannelId, { embeds: [embed] });
}

/** /lavagem — divide o valor entre facção e membro. */
export async function executeLavagem(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "staff", "registrar lavagem"))) return;

  const totalCents = parseMoneyToCents(interaction.options.getString("valor", true));
  if (totalCents === null || totalCents <= 0) {
    return interaction.editReply({ embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("warning")} Valor inválido`, description: "Informe o valor lavado, ex: `25000`.", color: "danger" })] });
  }

  const split = Math.min(100, Math.max(0, interaction.options.getInteger("faccao") ?? 30));
  const member = (interaction.options.getMember("membro") as GuildMember | null) ?? (interaction.member as GuildMember);
  if (!member) return interaction.editReply({ content: "Membro não encontrado." });

  const factionCents = Math.round((totalCents * split) / 100);
  const memberCents = totalCents - factionCents;

  await recordCash({
    guildId: interaction.guild.id,
    kind: "LAVAGEM",
    amountCents: factionCents,
    reason: `lavagem de ${money(totalCents)} (${split}% facção)`,
    userId: member.id,
  });

  const data = await cashSummary(interaction.guild.id);

  const embed = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("wash")} Lavagem registrada`,
    description: `Divisão de **${money(totalCents)}** entre facção e membro.`,
    color: "info",
  }).addFields(
    { name: "Total lavado", value: money(totalCents), inline: true },
    { name: `Facção (${split}%)`, value: money(factionCents), inline: true },
    { name: `Membro (${100 - split}%)`, value: money(memberCents), inline: true },
    { name: "Membro", value: `${member}`, inline: true },
    { name: "Caixa agora", value: money(data.balance), inline: true },
    { name: "Registrado por", value: `${interaction.user}`, inline: true },
  );

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.cashLogChannelId ?? cfg.logChannelId, { embeds: [embed] });
}
