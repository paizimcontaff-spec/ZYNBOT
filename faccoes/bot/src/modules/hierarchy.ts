import { EmbedBuilder, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { ensureGuild } from "../lib/guild";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { requireAccess } from "../lib/permissions";
import { applyRank, buildNickname, clearFactionRoles, getCurrentRank, getLadder, nextRank } from "../lib/rank";
import { factionEmbed, fieldValue } from "../lib/ui";
import { emoji } from "../lib/emojis";

function memberFrom(interaction: ChatInputCommandInteraction): GuildMember | null {
  return (interaction.options.getMember("usuario") as GuildMember | null) ?? null;
}

/** /promover e /rebaixar — move o membro um degrau na escada de cargos. */
export async function changeRank(interaction: ChatInputCommandInteraction, direction: 1 | -1) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "manager", "alterar a hierarquia"))) return;

  const target = memberFrom(interaction);
  if (!target) {
    return interaction.editReply({ embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("warning")} Membro não encontrado`, description: "O usuário informado não está no servidor.", color: "danger" })] });
  }

  const ladder = await getLadder(interaction.guild.id);
  if (ladder.length === 0) {
    return interaction.editReply({
      embeds: [
        factionEmbed(interaction.guild, cfg, {
          title: `${emoji("warning")} Hierarquia não configurada`,
          description: "Cadastre os cargos em `/config-cargos` (cargo + nome + nível) antes de promover ou rebaixar.",
          color: "warning",
        }),
      ],
    });
  }

  const current = await getCurrentRank(target, interaction.guild.id);
  const next = nextRank(ladder, current, direction);

  if (!next) {
    return interaction.editReply({
      embeds: [
        factionEmbed(interaction.guild, cfg, {
          title: direction === 1 ? `${emoji("next")} Já está no topo` : `${emoji("remove")} Já está no menor cargo`,
          description: `${target} ${current ? `está em **${current.name}**` : "não possui cargo na escada"} — não há degrau ${direction === 1 ? "acima" : "abaixo"}.`,
          color: "warning",
        }),
      ],
    });
  }

  const dbMember = await prisma.member.findUnique({
    where: { guildId_userId: { guildId: interaction.guild.id, userId: target.id } },
  });
  const nickname = await applyRank(target, {
    ladder,
    target: next,
    cfg,
    rpName: dbMember?.rpName ?? null,
    rpId: dbMember?.rpId ?? null,
  });

  const reason = interaction.options.getString("motivo")?.trim() || "não informado";

  const embed = new EmbedBuilder()
    .setColor(direction === 1 ? 0x57f287 : 0xfee75c)
    .setTitle(direction === 1 ? `${emoji("promotion")} Promoção registrada` : `${emoji("remove")} Rebaixamento registrado`)
    .addFields(
      { name: "Membro", value: `${target}`, inline: true },
      { name: "De", value: current?.name ?? "sem cargo", inline: true },
      { name: "Para", value: `**${next.name}**`, inline: true },
      { name: "Apelido", value: `\`${nickname}\``, inline: true },
      { name: "Por", value: `${interaction.user}`, inline: true },
      { name: "Motivo", value: reason, inline: false },
    )
    .setFooter({ text: cfg.factionName })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed] });
}

/** /pd — exoneração: remove cargos, reseta apelido e registra o motivo. */
export async function exonerate(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "manager", "exonerar membros"))) return;

  const target = memberFrom(interaction);
  if (!target) {
    return interaction.editReply({ embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("warning")} Membro não encontrado`, description: "O usuário informado não está no servidor.", color: "danger" })] });
  }
  if (target.id === interaction.user.id) {
    return interaction.editReply({ embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("warning")} Ação inválida`, description: "Você não pode se exonerar.", color: "warning" })] });
  }

  const reason = interaction.options.getString("motivo", true).trim();
  const ladder = await getLadder(interaction.guild.id);
  const previous = await getCurrentRank(target, interaction.guild.id);

  await clearFactionRoles(target, ladder, cfg);
  await target.setNickname(null, "Exoneração (PD)").catch(() => null);
  await prisma.warning.updateMany({
    where: { guildId: interaction.guild.id, userId: target.id, active: true },
    data: { active: false, removedAt: new Date(), removedById: interaction.user.id },
  });

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle(`${emoji("door")} Exoneração (PD)`)
    .addFields(
      { name: "Membro", value: `${target} (\`${target.user.username}\`)`, inline: true },
      { name: "Cargo anterior", value: previous?.name ?? "sem cargo", inline: true },
      { name: "Aplicada por", value: `${interaction.user}`, inline: true },
      { name: "Motivo", value: reason },
    )
    .setFooter({ text: cfg.factionName })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed] });

  const dm = factionEmbed(null, cfg, {
    title: `${emoji("door")} Você foi exonerado`,
    description: `Sua ficha na **${cfg.factionName}** foi encerrada.\n\n**Motivo:** ${reason}\n\nSe achar que houve engano, procure a liderança.`,
    color: "danger",
  });
  await target.send({ embeds: [dm] }).catch(() => null);
}

/** /ficha — histórico completo do membro (set, farm, adv, ausências, baú, caixa). */
export async function showFicha(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  const target = ((interaction.options.getMember("usuario") as GuildMember | null) ?? (interaction.member as GuildMember));
  if (!target) return interaction.editReply({ content: "Membro não encontrado." });

  const [member, ladder, warnings, farm, absences, movements, applications] = await Promise.all([
    prisma.member.findUnique({ where: { guildId_userId: { guildId: interaction.guild.id, userId: target.id } } }),
    getLadder(interaction.guild.id),
    prisma.warning.findMany({ where: { guildId: interaction.guild.id, userId: target.id, active: true }, orderBy: { createdAt: "desc" } }),
    prisma.farmEntry.aggregate({ where: { guildId: interaction.guild.id, userId: target.id }, _sum: { points: true, quantity: true }, _count: true }),
    prisma.absence.findMany({ where: { guildId: interaction.guild.id, userId: target.id }, orderBy: { createdAt: "desc" }, take: 3 }),
    prisma.stockMovement.findMany({ where: { guildId: interaction.guild.id, userId: target.id }, orderBy: { createdAt: "desc" }, take: 5, include: { item: true } }),
    prisma.setApplication.findMany({ where: { guildId: interaction.guild.id, userId: target.id }, orderBy: { createdAt: "desc" }, take: 1 }),
  ]);

  const rank = ladder.filter((r) => target.roles.cache.has(r.roleId)).sort((a, b) => b.level - a.level)[0] ?? null;

  const embed = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("list")} Ficha — ${member?.rpName ?? target.user.username}`,
    description: `${target} · \`${target.id}\``,
    thumbnailUrl: target.user.displayAvatarURL({ size: 256 }),
    color: warnings.length >= 3 ? "danger" : warnings.length > 0 ? "warning" : "primary",
  })
    .addFields(
      { name: "Cargo atual", value: rank?.name ?? "sem cargo na escada", inline: true },
      { name: "ID / Passaporte", value: member?.rpId ?? "não informado", inline: true },
      { name: "Entrou em", value: `<t:${Math.floor((member?.joinedAt ?? target.joinedAt ?? new Date()).getTime() / 1000)}:D>`, inline: true },
      { name: "Farm total", value: `${farm._sum.quantity ?? 0} itens · ${farm._sum.points ?? 0} pts (${farm._count} entregas)`, inline: true },
      { name: "Advertências ativas", value: `${warnings.length}/3`, inline: true },
      { name: "Último set", value: applications[0] ? `${applications[0].status} · <t:${Math.floor(applications[0].createdAt.getTime() / 1000)}:d>` : "sem registro", inline: true },
    );

  embed.addFields({
    name: "Advertências",
    value: fieldValue(
      warnings.map(
        (w) => `• **${w.level}ª** ${w.reason} — expira <t:${Math.floor(w.expiresAt.getTime() / 1000)}:R> (<@${w.issuedById}>)`,
      ),
    ),
    inline: false,
  });

  embed.addFields({
    name: "Ausências",
    value: fieldValue(absences.map((a) => `• ${a.fromDate} → ${a.toDate}: ${a.reason}`)),
    inline: false,
  });

  embed.addFields({
    name: "Últimas movimentações no baú",
    value: fieldValue(
      movements.map(
        (m) => `• ${m.type === "IN" ? emoji("download") : emoji("upload")} ${m.quantity}× ${m.item.name} — <t:${Math.floor(m.createdAt.getTime() / 1000)}:R>`,
      ),
    ),
    inline: false,
  });

  return interaction.editReply({ embeds: [embed] });
}

/** Sugestão de apelido (usado em /config-cargos ao validar o formato). */
export function previewNickname(member: GuildMember, rankName: string, rpName?: string | null, rpId?: string | null) {
  return buildNickname({ rankName, rpName, rpId, fallbackName: member.user.username });
}
