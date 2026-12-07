import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  ModalBuilder,
  PermissionFlagsBits,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Guild,
  type GuildMember,
  type ModalSubmitInteraction,
  type OverwriteResolvable,
  type TextChannel,
} from "discord.js";
import { ensureGuild, guildContext, memberContext } from "../lib/guild";
import { getPanel } from "../lib/panelTemplate";
import { parseVariables } from "../lib/parseVariables";
import { protocol, slugifyChannelName } from "../lib/format";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { createTranscript } from "../lib/transcript";
import { sendPanelDm } from "../lib/render";
import { EmbedBuilder } from "discord.js";
import { emoji } from "../lib/emojis";

function ticketButtons(): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("ticket:claim").setLabel("Assumir Ticket").setEmoji(`${emoji("member")}`).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("ticket:add").setLabel("Adicionar Membro").setEmoji(`${emoji("add")}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:notify").setLabel("Notificar DM").setEmoji(`${emoji("send")}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId("ticket:close").setLabel("Fechar Ticket").setEmoji(`${emoji("lock")}`).setStyle(ButtonStyle.Danger),
  );
}

const ticketChannelPermissions = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.ReadMessageHistory,
  PermissionFlagsBits.AttachFiles,
  PermissionFlagsBits.EmbedLinks,
];

/** Abre um ticket na categoria escolhida no select do painel. */
export async function openTicket(interaction: ButtonInteraction, categoryValue?: string) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const guild = interaction.guild;
  const cfg = await ensureGuild(guild);
  const { config } = await getPanel(guild.id, "TICKETS");

  const category =
    config.categories.find((c) => c.value === categoryValue) ?? config.categories[0] ?? { label: "Suporte", emoji: `${emoji("gear")}`, value: "suporte" };

  const ticketProtocol = protocol();
  const ctx = guildContext(guild, cfg, {
    ...memberContext(interaction.member as GuildMember),
    categoria: category.label,
    protocolo: ticketProtocol,
  });

  const channelName = slugifyChannelName(parseVariables(config.channelPattern, ctx)) || `ticket-${ticketProtocol.toLowerCase()}`;

  const overwrites: OverwriteResolvable[] = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: interaction.user.id, allow: ticketChannelPermissions },
  ];

  if (interaction.client.user) {
    overwrites.push({ id: interaction.client.user.id, allow: ticketChannelPermissions });
  }
  if (cfg.staffRoleId) overwrites.push({ id: cfg.staffRoleId, allow: ticketChannelPermissions });
  if (cfg.managerRoleId) overwrites.push({ id: cfg.managerRoleId, allow: ticketChannelPermissions });

  const channel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: cfg.ticketCategoryId ?? undefined,
    topic: `Ticket ${ticketProtocol} • ${category.label} • aberto por ${interaction.user.tag}`,
    permissionOverwrites: overwrites,
  });

  await prisma.ticket.create({
    data: {
      guildId: guild.id,
      protocol: ticketProtocol,
      category: category.label,
      channelId: channel.id,
      userId: interaction.user.id,
      subject: category.label,
    },
  });

  const welcome = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`Ticket ${ticketProtocol} • ${category.label}`)
    .setDescription(parseVariables(config.messages.welcome ?? "", ctx))
    .setTimestamp();

  await channel.send({ content: `${interaction.user}`, embeds: [welcome], components: [ticketButtons()] });

  // Mensagem no privado configurada no painel (silenciosa se a DM estiver fechada).
  await sendPanelDm(interaction.user, config, ctx, {
    name: guild.name,
    iconUrl: guild.iconURL({ size: 128 }),
  });

  await interaction.editReply({ content: `${emoji("confirm")} Ticket aberto em ${channel}.` });
}

export async function claimTicket(interaction: ButtonInteraction) {
  if (!interaction.guild || !interaction.channel) return;
  const ticket = await prisma.ticket.findUnique({ where: { channelId: interaction.channel.id } });
  if (!ticket) return interaction.reply({ content: "Este canal não é um ticket.", ephemeral: true });
  if (ticket.claimedById) {
    return interaction.reply({ content: `Este ticket já foi assumido por <@${ticket.claimedById}>.`, ephemeral: true });
  }

  const cfg = await ensureGuild(interaction.guild);
  const { config } = await getPanel(interaction.guild.id, "TICKETS");
  const ctx = guildContext(interaction.guild, cfg, {
    ...memberContext(interaction.member as GuildMember),
    categoria: ticket.category,
    protocolo: ticket.protocol,
  });

  await prisma.ticket.update({ where: { id: ticket.id }, data: { claimedById: interaction.user.id } });
  await interaction.reply({ content: parseVariables(config.messages.claimed ?? "", ctx) });
}

export async function openAddMemberModal(interaction: ButtonInteraction) {
  const modal = new ModalBuilder().setCustomId("ticket:add:modal").setTitle("Adicionar membro ao ticket");
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("member")
        .setLabel("ID ou @menção do membro")
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(64),
    ),
  );
  await interaction.showModal(modal);
}

export async function handleAddMemberModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild || !interaction.channel || !("permissionOverwrites" in interaction.channel)) return;
  const raw = interaction.fields.getTextInputValue("member").trim();
  const memberId = raw.replace(/[<@!>]/g, "");

  const member = await interaction.guild.members.fetch(memberId).catch(() => null);
  if (!member) return interaction.reply({ content: "Membro não encontrado nesse servidor.", ephemeral: true });

  const channel = interaction.channel as TextChannel;
  await channel.permissionOverwrites.edit(member.id, {
    ViewChannel: true,
    SendMessages: true,
    ReadMessageHistory: true,
  });

  const cfg = await ensureGuild(interaction.guild);
  const { config } = await getPanel(interaction.guild.id, "TICKETS");
  const ctx = guildContext(interaction.guild, cfg, { ...memberContext(member) });

  await interaction.reply({ content: parseVariables(config.messages.addedMember ?? "", ctx) });
}

export async function openNotifyModal(interaction: ButtonInteraction) {
  const modal = new ModalBuilder().setCustomId("ticket:notify:modal").setTitle("Notificar por DM");
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("message")
        .setLabel("Mensagem para o solicitante")
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(1500),
    ),
  );
  await interaction.showModal(modal);
}

export async function handleNotifyModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild || !interaction.channel) return;
  const ticket = await prisma.ticket.findUnique({ where: { channelId: interaction.channel.id } });
  if (!ticket) return interaction.reply({ content: "Este canal não é um ticket.", ephemeral: true });

  const message = interaction.fields.getTextInputValue("message");
  const user = await interaction.client.users.fetch(ticket.userId).catch(() => null);
  if (!user) return interaction.reply({ content: "Solicitante não encontrado.", ephemeral: true });

  const ok = await user
    .send({
      embeds: [
        new EmbedBuilder()
          .setColor(0x5865f2)
          .setTitle(`Mensagem sobre o ticket ${ticket.protocol}`)
          .setDescription(message)
          .setFooter({ text: interaction.guild.name })
          .setTimestamp(),
      ],
    })
    .then(() => true)
    .catch(() => false);

  const cfg = await ensureGuild(interaction.guild);
  const { config } = await getPanel(interaction.guild.id, "TICKETS");
  const ctx = guildContext(interaction.guild, cfg, { protocolo: ticket.protocol });

  await interaction.reply({
    content: ok ? parseVariables(config.messages.notified ?? "", ctx) : `${emoji("warning")} Não foi possível enviar a DM (usuário pode estar com DMs fechadas).`,
    ephemeral: true,
  });
}

export async function closeTicket(interaction: ButtonInteraction) {
  if (!interaction.guild || !interaction.channel) return;
  await interaction.deferReply({ ephemeral: true });

  const guild: Guild = interaction.guild;
  const channel = interaction.channel as TextChannel;
  const ticket = await prisma.ticket.findUnique({ where: { channelId: channel.id } });
  const cfg = await ensureGuild(guild);
  const { config } = await getPanel(guild.id, "TICKETS");

  const ctx = guildContext(guild, cfg, {
    ...memberContext(interaction.member as GuildMember),
    categoria: ticket?.category ?? "Atendimento",
    protocolo: ticket?.protocol ?? channel.name,
  });

  const transcript = await createTranscript(channel, { guildName: guild.name, protocol: ticket?.protocol ?? channel.name });

  if (ticket) {
    await prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        status: "CLOSED",
        closedAt: new Date(),
        transcriptUrl: transcript.savedPath,
      },
    });
  }

  const logEmbed = new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle(parseVariables(config.messages.logTitle ?? "Ticket encerrado", ctx))
    .addFields(
      { name: "Protocolo", value: `\`${ticket?.protocol ?? "—"}\``, inline: true },
      { name: "Categoria", value: ticket?.category ?? "—", inline: true },
      { name: "Aberto por", value: ticket ? `<@${ticket.userId}>` : "—", inline: true },
      { name: "Fechado por", value: `${interaction.user}`, inline: true },
      { name: "Assumido por", value: ticket?.claimedById ? `<@${ticket.claimedById}>` : "ninguém", inline: true },
    )
    .setTimestamp();

  await sendLog(interaction.client, cfg.logChannelId, { embeds: [logEmbed], files: [transcript.attachment] });
  await interaction.editReply({ content: parseVariables(config.messages.closed ?? "", ctx) });

  if (cfg.ticketArchiveCategoryId) {
    await channel.setParent(cfg.ticketArchiveCategoryId, { lockPermissions: false }).catch(() => null);
    await channel.permissionOverwrites.edit(guild.roles.everyone.id, { ViewChannel: false }).catch(() => null);
    await channel
      .send({
        embeds: [new EmbedBuilder().setColor(0xed4245).setDescription(`${emoji("lock")} Ticket encerrado. Canal arquivado.`)],
        components: [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder().setCustomId("ticket:delete").setLabel("Excluir Canal").setEmoji(`${emoji("trash")}`).setStyle(ButtonStyle.Danger),
          ),
        ],
      })
      .catch(() => null);
    return;
  }

  await channel.delete(`Ticket ${ticket?.protocol ?? ""} encerrado por ${interaction.user.tag}`).catch(() => null);
}

export async function deleteTicketChannel(interaction: ButtonInteraction) {
  if (!interaction.channel || interaction.channel.type !== ChannelType.GuildText) return;
  await interaction.reply({ content: "Canal será excluído em 3 segundos…", ephemeral: true });
  setTimeout(() => {
    interaction.channel?.delete("Ticket excluído pela staff").catch(() => null);
  }, 3000);
}
