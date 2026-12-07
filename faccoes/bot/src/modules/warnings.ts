import { EmbedBuilder, type ChatInputCommandInteraction, type GuildMember } from "discord.js";
import { ensureGuild } from "../lib/guild";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { requireAccess } from "../lib/permissions";
import { clearFactionRoles, getLadder } from "../lib/rank";
import { factionEmbed } from "../lib/ui";
import { emoji } from "../lib/emojis";

const WARN_VALID_DAYS = 30;

export async function activeWarnings(guildId: string, userId: string) {
  return prisma.warning.findMany({
    where: { guildId, userId, active: true },
    orderBy: { createdAt: "desc" },
  });
}

/** /adv — 3 advertências em 30 dias = PD automático + alerta para a liderança. */
export async function executeAdv(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "staff", "aplicar advertências"))) return;

  const target = interaction.options.getMember("usuario") as GuildMember | null;
  if (!target) {
    return interaction.editReply({ embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("warning")} Membro não encontrado`, description: "O usuário não está no servidor.", color: "danger" })] });
  }

  const reason = interaction.options.getString("motivo", true).trim();
  const active = await activeWarnings(interaction.guild.id, target.id);
  const level = active.length + 1;

  const warning = await prisma.warning.create({
    data: {
      guildId: interaction.guild.id,
      userId: target.id,
      reason,
      level,
      issuedById: interaction.user.id,
      expiresAt: new Date(Date.now() + WARN_VALID_DAYS * 86400000),
    },
  });

  const base = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("warning")} ${level}ª advertência aplicada`,
    description: `${target} recebeu uma advertência.\n\n**Motivo:** ${reason}\n**Validade:** ${WARN_VALID_DAYS} dias (<t:${Math.floor(warning.expiresAt.getTime() / 1000)}:R>)`,
    color: level >= 3 ? "danger" : "warning",
  }).addFields(
    { name: "Membro", value: `${target}`, inline: true },
    { name: "Aplicada por", value: `${interaction.user}`, inline: true },
    { name: "Total ativo", value: `${level}/3`, inline: true },
  );

  if (level < 3) {
    await interaction.editReply({ embeds: [base] });
    await sendLog(interaction.client, cfg.logChannelId, { embeds: [base] });
    await target
      .send({
        embeds: [
          factionEmbed(null, cfg, {
            title: `${emoji("warning")} Advertência ${level}/3`,
            description: `Você recebeu uma advertência na **${cfg.factionName}**.\n\n**Motivo:** ${reason}\n\nAo chegar em 3 advertências ativas você é exonerado automaticamente.`,
            color: "warning",
          }),
        ],
      })
      .catch(() => null);
    return;
  }

  // 3ª advertência: exoneração automática.
  const ladder = await getLadder(interaction.guild.id);
  await clearFactionRoles(target, ladder, cfg);
  await target.setNickname(null, "3 advertências").catch(() => null);

  const embed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle(`${emoji("forbidden")} Limite de advertências atingido — PD aplicado`)
    .setDescription(
      `${target} chegou a **3 advertências ativas** e foi exonerado automaticamente.\n\n**Motivo da última:** ${reason}\n\nA liderança foi notificada.`,
    )
    .addFields({ name: "Aplicado por", value: `${interaction.user}`, inline: true })
    .setFooter({ text: cfg.factionName })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed], content: cfg.managerRoleId ? `<@&${cfg.managerRoleId}>` : undefined });
  await target
    .send({
      embeds: [
        factionEmbed(null, cfg, {
          title: `${emoji("forbidden")} Você foi exonerado`,
          description: `Suas 3 advertências ativas na **${cfg.factionName}** resultaram em exoneração automática.\n\n**Último motivo:** ${reason}`,
          color: "danger",
        }),
      ],
    })
    .catch(() => null);
}

/** /remover-adv — desativa a advertência mais recente. */
export async function executeRemoveAdv(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "manager", "remover advertências"))) return;

  const target = interaction.options.getMember("usuario") as GuildMember | null;
  if (!target) return interaction.editReply({ content: "Membro não encontrado." });

  const active = await activeWarnings(interaction.guild.id, target.id);
  const last = active[0];
  if (!last) {
    return interaction.editReply({
      embeds: [factionEmbed(interaction.guild, cfg, { title: "ℹ️ Nada para remover", description: `${target} não tem advertências ativas.`, color: "info" })],
    });
  }

  await prisma.warning.update({
    where: { id: last.id },
    data: { active: false, removedAt: new Date(), removedById: interaction.user.id },
  });

  const embed = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("confirm")} Advertência removida`,
    description: `${target} agora tem **${active.length - 1}/3** advertências ativas.\n\n**Removida:** ${last.reason}`,
    color: "success",
  }).addFields({ name: "Removida por", value: `${interaction.user}`, inline: true });

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed] });
}
