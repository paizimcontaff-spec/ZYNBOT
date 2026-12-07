import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type GuildMember,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { ensureGuild, guildContext, memberContext } from "../lib/guild";
import { getPanel } from "../lib/panelTemplate";
import { parseVariables } from "../lib/parseVariables";
import { formatBRL, protocol, slugifyChannelName } from "../lib/format";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { sendPanelDm } from "../lib/render";
import { emoji } from "../lib/emojis";

export async function openOrderMode(interaction: ButtonInteraction) {
  const select = new StringSelectMenuBuilder()
    .setCustomId("order:mode")
    .setPlaceholder("Tipo de cliente")
    .addOptions(
      { label: "Cliente normal", value: "normal", emoji: `${emoji("member")}`, description: "Tabela de preço cheia" },
      { label: "Parceria", value: "parceria", emoji: `${emoji("partnership")}`, description: "Preço com desconto de parceria" },
    );

  await interaction.reply({
    content: "Você é cliente normal ou de parceria?",
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
    ephemeral: true,
  });
}

export async function handleOrderModeSelect(interaction: StringSelectMenuInteraction) {
  const mode = interaction.values[0] === "parceria" ? "parceria" : "normal";
  if (!interaction.guild) return;
  const { config } = await getPanel(interaction.guild.id, "ENCOMENDAS");

  const catalog = (config.products ?? [])
    .slice(0, 15)
    .map((p) => `• ${p.name} — ${formatBRL(p.priceCents)}`)
    .join("\n");

  const modal = new ModalBuilder()
    .setCustomId(`order:modal:${mode}`)
    .setTitle(mode === "parceria" ? "Encomenda — Parceria" : "Encomenda — Preço normal");

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("items")
        .setLabel("Itens (um por linha: nome x quantidade)")
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(1000)
        .setPlaceholder("ex:\nmochila x2\nradio x1"),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("notes")
        .setLabel("Observações (opcional)")
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setMaxLength(300),
    ),
  );

  await interaction.showModal(modal);
  if (catalog) {
    await interaction
      .followUp({ content: `**Catálogo:**\n${catalog}`, ephemeral: true })
      .catch(() => null);
  }
}

interface ParsedLine {
  name: string;
  quantity: number;
  unitPrice: number;
}

export async function handleOrderModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const mode = interaction.customId.split(":")[2] === "parceria" ? "parceria" : "normal";
  const guild = interaction.guild;
  const cfg = await ensureGuild(guild);
  const { config } = await getPanel(guild.id, "ENCOMENDAS");

  const discount = Math.max(0, Math.min(100, config.partnerDiscount ?? 20));
  const multiplier = mode === "parceria" ? (100 - discount) / 100 : 1;

  const raw = interaction.fields.getTextInputValue("items");
  const notes = interaction.fields.getTextInputValue("notes").trim();

  const lines: ParsedLine[] = raw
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
  const orderProtocol = protocol();
  const ctx = guildContext(guild, cfg, {
    ...memberContext(interaction.member as GuildMember),
    protocolo: orderProtocol,
    categoria: formatBRL(totalCents),
  });

  const pattern = config.channelPattern || "encomenda-{username}-{protocolo}";
  const channelName = slugifyChannelName(parseVariables(pattern, ctx)) || `encomenda-${orderProtocol.toLowerCase()}`;

  const channel = await guild.channels.create({
    name: channelName,
    type: ChannelType.GuildText,
    parent: cfg.ticketCategoryId ?? undefined,
    topic: `Encomenda ${orderProtocol} • ${mode === "parceria" ? "parceria" : "normal"} • ${formatBRL(totalCents)}`,
    permissionOverwrites: [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
      { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
      ...(cfg.managerRoleId
        ? [{ id: cfg.managerRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] }]
        : []),
    ],
  });

  const order = await prisma.order.create({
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
    .map((l) => `• **${l.name}** × ${l.quantity} — ${l.unitPrice > 0 ? formatBRL(l.unitPrice * l.quantity) : "a combinar"}`)
    .join("\n");

  const embed = new EmbedBuilder()
    .setColor(mode === "parceria" ? 0x57f287 : 0x5865f2)
    .setTitle(`${emoji("product")} Encomenda ${order.protocol}`)
    .setDescription(itemLines)
    .addFields(
      { name: "Cliente", value: `${interaction.user}`, inline: true },
      { name: "Tipo", value: mode === "parceria" ? `Parceria (−${discount}%)` : "Normal", inline: true },
      { name: "Total", value: `**${formatBRL(totalCents)}**`, inline: true },
    )
    .setTimestamp();

  if (notes) embed.addFields({ name: "Observações", value: notes.slice(0, 1024) });

  await channel.send({
    content: `${interaction.user}`,
    embeds: [embed],
    components: [
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setCustomId(`order:done:${order.id}`).setLabel("Marcar como Entregue").setEmoji(`${emoji("confirm")}`).setStyle(ButtonStyle.Success),
        new ButtonBuilder().setCustomId(`order:cancel:${order.id}`).setLabel("Cancelar").setEmoji(`${emoji("cancel")}`).setStyle(ButtonStyle.Danger),
      ),
    ],
  });

  // Resumo no privado do cliente (se ligado no painel).
  await sendPanelDm(interaction.user, config, ctx, {
    name: guild.name,
    iconUrl: guild.iconURL({ size: 128 }),
  });

  await interaction.editReply({ content: parseVariables(config.messages.created ?? "", ctx) });
  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed] });
}

export async function handleOrderAction(interaction: ButtonInteraction, action: "done" | "cancel") {
  const id = interaction.customId.split(":")[2];
  if (!id) return;
  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return interaction.reply({ content: "Encomenda não encontrada.", ephemeral: true });

  await prisma.order.update({
    where: { id },
    data: { status: action === "done" ? "DONE" : "CANCELLED" },
  });

  await interaction.reply({
    content: action === "done" ? `${emoji("confirm")} Encomenda marcada como entregue.` : `${emoji("cancel")} Encomenda cancelada.`,
  });

  if (action === "cancel" && interaction.channel && interaction.channel.type === ChannelType.GuildText) {
    await interaction.channel.permissionOverwrites
      .edit(interaction.guild?.roles.everyone.id ?? "", { ViewChannel: false })
      .catch(() => null);
  }
}
