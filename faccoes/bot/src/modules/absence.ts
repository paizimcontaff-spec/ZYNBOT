import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction,
} from "discord.js";
import { ensureGuild } from "../lib/guild";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { factionEmbed } from "../lib/ui";
import { emoji } from "../lib/emojis";

export async function openAbsenceModal(interaction: ButtonInteraction) {
  const modal = new ModalBuilder().setCustomId("absence:modal").setTitle("Justificar ausência");
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("from")
        .setLabel("Data de saída (DD/MM/AAAA)")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(10)
        .setPlaceholder("ex: 10/12/2026"),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("to")
        .setLabel("Data de retorno (DD/MM/AAAA)")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(10)
        .setPlaceholder("ex: 20/12/2026"),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("reason")
        .setLabel("Motivo")
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(500)
        .setPlaceholder("Descreva o motivo da ausência"),
    ),
  );
  return interaction.showModal(modal);
}

function isValidDate(value: string): boolean {
  return /^\d{2}\/\d{2}\/\d{4}$/.test(value);
}

export async function handleAbsenceModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);

  const from = interaction.fields.getTextInputValue("from").trim();
  const to = interaction.fields.getTextInputValue("to").trim();
  const reason = interaction.fields.getTextInputValue("reason").trim();

  if (!isValidDate(from) || !isValidDate(to)) {
    return interaction.editReply({ content: "Datas inválidas. Use o formato `DD/MM/AAAA`." });
  }

  await prisma.absence.create({
    data: { guildId: interaction.guild.id, userId: interaction.user.id, fromDate: from, toDate: to, reason },
  });

  const embed = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("calendar")} Ausência justificada`,
    description: `${interaction.user} ficará ausente.\n\n**Saída:** ${from}\n**Retorno:** ${to}\n**Motivo:** ${reason}`,
    color: "warning",
    thumbnailUrl: interaction.user.displayAvatarURL({ size: 256 }),
  });

  await interaction.editReply({ embeds: [embed] });

  const channelId = cfg.absenceChannelId ?? cfg.logChannelId;
  await sendLog(interaction.client, channelId, { embeds: [embed] });

  await interaction.user
    .send({
      embeds: [
        factionEmbed(null, cfg, {
          title: `${emoji("calendar")} Ausência registrada`,
          description: `Sua ausência na **${cfg.factionName}** foi registrada.\n\n**Saída:** ${from}\n**Retorno:** ${to}\n**Motivo:** ${reason}`,
          color: "info",
        }),
      ],
    })
    .catch(() => null);
}
