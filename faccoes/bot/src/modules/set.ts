import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type GuildMember,
  type ModalSubmitInteraction,
} from "discord.js";
import { ensureGuild, guildContext, memberContext } from "../lib/guild";
import { getPanel } from "../lib/panelTemplate";
import { parseVariables } from "../lib/parseVariables";
import { slugifyChannelName } from "../lib/format";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { sendPanelDm } from "../lib/render";
import { emoji } from "../lib/emojis";

export async function openSetModal(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  const { config } = await getPanel(interaction.guild.id, "SET");

  const modal = new ModalBuilder().setCustomId("set:modal").setTitle(config.messages.modalTitle ?? "Ficha de Recrutamento");
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("rp_name").setLabel("Nome RP").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(60),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("rp_id").setLabel("ID na Cidade").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(12),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("phone").setLabel("Telefone").setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(20),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("recruiter").setLabel("Quem Recrutou").setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(80),
    ),
  );

  await interaction.showModal(modal);
}

export async function handleSetModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const guild = interaction.guild;
  const cfg = await ensureGuild(guild);
  const { config } = await getPanel(guild.id, "SET");

  const rpName = interaction.fields.getTextInputValue("rp_name").trim();
  const rpId = interaction.fields.getTextInputValue("rp_id").trim();
  const phone = interaction.fields.getTextInputValue("phone").trim();
  const recruiter = interaction.fields.getTextInputValue("recruiter").trim();

  const ctx = guildContext(guild, cfg, {
    ...memberContext(interaction.member as GuildMember),
    rp_nome: rpName,
    rp_id: rpId,
    recrutador: recruiter,
  });

  const reviewChannelId = cfg.setReviewChannelId ?? cfg.logChannelId;
  if (!reviewChannelId) {
    return interaction.editReply({
      content: `${emoji("warning")} A gerência ainda não configurou o canal de avaliação de fichas (\`/configurar\`).`,
    });
  }

  const channel = await guild.channels.fetch(reviewChannelId).catch(() => null);
  if (!channel || channel.type !== ChannelType.GuildText) {
    return interaction.editReply({ content: `${emoji("warning")} Canal de avaliação inválido.` });
  }

  const application = await prisma.setApplication.create({
    data: { guildId: guild.id, userId: interaction.user.id, rpName, rpId, phone, recruiter, channelId: reviewChannelId },
  });

  const embed = new EmbedBuilder()
    .setColor(0xfee75c)
    .setTitle(parseVariables(config.messages.logTitle ?? "Nova ficha de recrutamento", ctx))
    .setThumbnail(interaction.user.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: "Candidato", value: `${interaction.user} (\`${interaction.user.id}\`)` },
      { name: "Nome RP", value: rpName, inline: true },
      { name: "ID na Cidade", value: rpId, inline: true },
      { name: "Telefone", value: phone || "não informado", inline: true },
      { name: "Quem recrutou", value: recruiter, inline: true },
    )
    .setFooter({ text: `Ficha ${application.id.slice(-6)}` })
    .setTimestamp();

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`set:approve:${application.id}`).setLabel("Aprovar").setEmoji(`${emoji("confirm")}`).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`set:reject:${application.id}`).setLabel("Recusar").setEmoji(`${emoji("cancel")}`).setStyle(ButtonStyle.Danger),
  );

  const sent = await channel.send({ content: `${interaction.user}`, embeds: [embed], components: [row] });
  await prisma.setApplication.update({ where: { id: application.id }, data: { messageId: sent.id } });

  // Confirmação no privado (se ligada no painel).
  await sendPanelDm(interaction.user, config, ctx, {
    name: guild.name,
    iconUrl: guild.iconURL({ size: 128 }),
  });

  await interaction.editReply({ content: parseVariables(config.messages.welcome ?? "", ctx) });
}

export async function handleSetDecision(interaction: ButtonInteraction, approve: boolean) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const guild = interaction.guild;
  const id = interaction.customId.split(":")[2];
  if (!id) return interaction.editReply({ content: "Ficha inválida." });

  const application = await prisma.setApplication.findUnique({ where: { id } });
  if (!application) return interaction.editReply({ content: "Ficha não encontrada." });
  if (application.status !== "PENDING") {
    return interaction.editReply({ content: `Esta ficha já foi ${application.status === "APPROVED" ? "aprovada" : "recusada"}.` });
  }

  const cfg = await ensureGuild(guild);
  const { config } = await getPanel(guild.id, "SET");
  const member = await guild.members.fetch(application.userId).catch(() => null);

  const ctx = guildContext(guild, cfg, {
    ...(member ? memberContext(member) : { user_id: application.userId }),
    rp_nome: application.rpName,
    rp_id: application.rpId,
    recrutador: application.recruiter,
  });

  await prisma.setApplication.update({
    where: { id },
    data: {
      status: approve ? "APPROVED" : "REJECTED",
      reviewerId: interaction.user.id,
      reviewedAt: new Date(),
    },
  });

  const resultEmbed = new EmbedBuilder()
    .setColor(approve ? 0x57f287 : 0xed4245)
    .setTitle(approve ? `${emoji("confirm")} Ficha aprovada` : `${emoji("cancel")} Ficha recusada`)
    .setDescription(approve ? parseVariables(config.messages.approved ?? "", ctx) : parseVariables(config.messages.rejected ?? "", ctx))
    .addFields(
      { name: "Candidato", value: member ? `${member}` : `<@${application.userId}>`, inline: true },
      { name: "Nome RP", value: application.rpName, inline: true },
      { name: "Revisor", value: `${interaction.user}`, inline: true },
    )
    .setTimestamp();

  if (approve && member) {
    // Apelido, cargos e canal privado de farm.
    await member
      .setNickname(`[${application.rpId}] ${application.rpName}`.slice(0, 32))
      .catch(() => null);

    const roles = [cfg.approvedRoleId, cfg.memberRoleId, cfg.staffRoleId].filter((r): r is string => Boolean(r));
    for (const roleId of roles) {
      await member.roles.add(roleId).catch(() => null);
    }

    await prisma.member.upsert({
      where: { guildId_userId: { guildId: guild.id, userId: member.id } },
      create: {
        guildId: guild.id,
        userId: member.id,
        rpName: application.rpName,
        rpId: application.rpId,
        phone: application.phone,
      },
      update: { rpName: application.rpName, rpId: application.rpId, phone: application.phone },
    });

    const farmName =
      slugifyChannelName(parseVariables(config.channelPattern || "farm-{rp_id}-{rp_nome}", ctx)) || `farm-${application.rpId}`;

    const farmChannel = await guild.channels.create({
      name: farmName,
      type: ChannelType.GuildText,
      parent: cfg.ticketCategoryId ?? undefined,
      topic: `Farm de ${application.rpName} • ID ${application.rpId}`,
      permissionOverwrites: [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: member.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
        ...(cfg.managerRoleId
          ? [{ id: cfg.managerRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }]
          : []),
      ],
    });

    await farmChannel
      .send({
        content: `${member}`,
        embeds: [
          new EmbedBuilder()
            .setColor(0x57f287)
            .setTitle(`${emoji("product")} Seu canal de farm`)
            .setDescription(
              `Bem-vindo(a), **${application.rpName}**!\nUse este canal para registrar entregas de farm e comprovantes.\n\n**ID:** \`${application.rpId}\``,
            ),
        ],
      })
      .catch(() => null);

    await member
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(0x57f287)
            .setTitle(`Aprovado em ${guild.name}`)
            .setDescription(parseVariables(config.messages.approved ?? "", ctx)),
        ],
      })
      .catch(() => null);
  } else if (member) {
    await member
      .send({
        embeds: [
          new EmbedBuilder()
            .setColor(0xed4245)
            .setTitle(`Recusado em ${guild.name}`)
            .setDescription(parseVariables(config.messages.rejected ?? "", ctx)),
        ],
      })
      .catch(() => null);
  }

  const components: ActionRowBuilder<ButtonBuilder>[] = [];
  if (interaction.message?.editable) {
    await interaction.message.edit({ embeds: [resultEmbed], components }).catch(() => null);
  }

  await sendLog(interaction.client, cfg.logChannelId, { embeds: [resultEmbed] });
  await interaction.editReply({ content: approve ? `${emoji("confirm")} Ficha aprovada.` : `${emoji("cancel")} Ficha recusada.` });
}
