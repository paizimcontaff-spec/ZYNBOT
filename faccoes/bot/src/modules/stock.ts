import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import type { Guild } from "@prisma/client";
import { ensureGuild } from "../lib/guild";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { requireAccess } from "../lib/permissions";
import { factionEmbed, fieldValue } from "../lib/ui";
import { emoji } from "../lib/emojis";

/* -------------------------------------------------------------------------- */
/* Embeds                                                                     */
/* -------------------------------------------------------------------------- */

export async function buildStockEmbed(guild: { name: string }, cfg: Guild) {
  const items = await prisma.stockItem.findMany({ where: { guildId: cfg.id }, orderBy: { name: "asc" } });

  const embed = factionEmbed(guild, cfg, {
    title: `${emoji("product")} Estoque — ${cfg.factionName}`,
    description: items.length
      ? "Quantidade atual de cada item do baú. Itens em **vermelho** estão abaixo do mínimo."
      : "Nenhum item cadastrado ainda. Use `/bau-config` para registrar os itens do baú.",
    color: "info",
  });

  if (items.length === 0) return embed;

  const lines = items.map((item) => {
    const low = item.minQuantity > 0 && item.quantity <= item.minQuantity;
    const icon = low ? `${emoji("dotRed")}` : item.quantity === 0 ? `${emoji("dotGrey")}` : `${emoji("dotGreen")}`;
    const minimum = item.minQuantity > 0 ? ` · mín. ${item.minQuantity}` : "";
    return `${icon} ${item.emoji ? `${item.emoji} ` : ""}**${item.name}** — \`${item.quantity} ${item.unit}\`${minimum}`;
  });

  const lowItems = items.filter((i) => i.minQuantity > 0 && i.quantity <= i.minQuantity);
  embed.addFields({ name: `Itens (${items.length})`, value: fieldValue(lines) });
  embed.addFields({
    name: "Situação",
    value: lowItems.length
      ? `${emoji("warning")} **${lowItems.length}** item(ns) no limite: ${lowItems.map((i) => i.name).join(", ")}`
      : `${emoji("confirm")} Nenhum item abaixo do mínimo.`,
  });

  return embed;
}

/** Alerta automático para a gerência quando um item cruza o mínimo. */
export async function alertLowStock(client: ButtonInteraction["client"], cfg: Guild, itemName: string, quantity: number, unit: string) {
  const channelId = cfg.stockAlertChannelId ?? cfg.logChannelId;
  if (!channelId) return;

  await sendLog(client, channelId, {
    embeds: [
      new EmbedBuilder()
        .setColor(0xed4245)
        .setTitle(`${emoji("warning")} Estoque abaixo do mínimo`)
        .setDescription(
          `O item **${itemName}** chegou a \`${quantity} ${unit}\` e precisa de reposição.\n\n**Facção:** ${cfg.factionName}`,
        )
        .setTimestamp(),
    ],
    content: cfg.managerRoleId ? `<@&${cfg.managerRoleId}>` : undefined,
  });
}

/* -------------------------------------------------------------------------- */
/* Fluxo do baú                                                               */
/* -------------------------------------------------------------------------- */

async function stockItems(guildId: string) {
  return prisma.stockItem.findMany({ where: { guildId }, orderBy: { name: "asc" } });
}

/** Botão "Abrir Baú" do painel → mostra depósito/retirada. */
export async function openBau(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  const cfg = await ensureGuild(interaction.guild);
  const items = await stockItems(interaction.guild.id);

  if (items.length === 0) {
    return interaction.reply({
      embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("product")} Baú vazio`, description: "Nenhum item cadastrado. A gerência pode usar `/bau-config`.", color: "warning" })],
      ephemeral: true,
    });
  }

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("stock:deposit:open").setLabel("Depositar Item").setEmoji(`${emoji("download")}`).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("stock:withdraw:open").setLabel("Retirar Item").setEmoji(`${emoji("upload")}`).setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("stock:view").setLabel("Ver Estoque").setEmoji(`${emoji("product")}`).setStyle(ButtonStyle.Secondary),
  );

  return interaction.reply({
    embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("product")} Baú da Facção`, description: "O que você deseja fazer?", color: "info" })],
    components: [row],
    ephemeral: true,
  });
}

/** Clica em Depositar/Retirar/Ver. */
export async function handleBauButton(interaction: ButtonInteraction, action: string) {
  if (!interaction.guild) return;
  const cfg = await ensureGuild(interaction.guild);

  if (action === "view") {
    return interaction.update({ embeds: [await buildStockEmbed(interaction.guild, cfg)], components: [] });
  }
  if (action === "deposit" || action === "withdraw") {
    const items = await stockItems(interaction.guild.id);
    if (items.length === 0) {
      return interaction.reply({ content: "Nenhum item cadastrado ainda.", ephemeral: true });
    }
    const select = new StringSelectMenuBuilder()
      .setCustomId(`stock:${action}:item`)
      .setPlaceholder(action === "deposit" ? "Qual item você vai depositar?" : "Qual item você vai retirar?")
      .addOptions(
        items.slice(0, 25).map((item) => ({
          label: item.name.slice(0, 100),
          value: item.id,
          description: `em estoque: ${item.quantity} ${item.unit}`.slice(0, 100),
          emoji: item.emoji ?? undefined,
        })),
      );
    return interaction.reply({
      content: action === "deposit" ? "Escolha o item para **depositar**:" : "Escolha o item para **retirar**:",
      components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
      ephemeral: true,
    });
  }
}

export async function handleStockItemSelect(interaction: StringSelectMenuInteraction, mode: string) {
  if (!interaction.guild) return;
  const itemId = interaction.values[0];
  if (!itemId) return;
  const item = await prisma.stockItem.findUnique({ where: { id: itemId } });
  if (!item) return interaction.reply({ content: "Item não encontrado.", ephemeral: true });

  const modal = new ModalBuilder()
    .setCustomId(`stock:${mode}:modal:${item.id}`)
    .setTitle(mode === "deposit" ? `Depositar — ${item.name}` : `Retirar — ${item.name}`);

  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("quantity")
        .setLabel(`Quantidade (${item.unit})`)
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(8)
        .setPlaceholder("ex: 10"),
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("note")
        .setLabel("Observação (opcional)")
        .setStyle(TextInputStyle.Short)
        .setRequired(false)
        .setMaxLength(200)
        .setPlaceholder("ex: entrega do farm, venda para o cliente X"),
    ),
  );

  return interaction.showModal(modal);
}

export async function handleStockModal(interaction: ModalSubmitInteraction, mode: string) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  const itemId = interaction.customId.split(":")[3];
  if (!mode || !itemId) return interaction.editReply({ content: "Operação inválida." });

  const item = await prisma.stockItem.findUnique({ where: { id: itemId } });
  if (!item) return interaction.editReply({ content: "Item não encontrado." });

  const quantity = Number.parseInt(interaction.fields.getTextInputValue("quantity").replace(/\D/g, ""), 10);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return interaction.editReply({ content: "Quantidade inválida." });
  }
  if (mode === "withdraw" && quantity > item.quantity) {
    return interaction.editReply({
      content: `${emoji("cancel")} Estoque insuficiente: há apenas **${item.quantity} ${item.unit}** de ${item.name}.`,
    });
  }

  const note = interaction.fields.getTextInputValue("note").trim() || null;
  const delta = mode === "deposit" ? quantity : -quantity;

  const updated = await prisma.$transaction(async (tx) => {
    const next = await tx.stockItem.update({ where: { id: item.id }, data: { quantity: { increment: delta } } });
    await tx.stockMovement.create({
      data: {
        guildId: interaction.guild!.id,
        itemId: item.id,
        userId: interaction.user.id,
        type: mode === "deposit" ? "IN" : "OUT",
        quantity,
        note,
      },
    });
    return next;
  });

  const embed = new EmbedBuilder()
    .setColor(mode === "deposit" ? 0x57f287 : 0xfee75c)
    .setTitle(mode === "deposit" ? `${emoji("download")} Depósito no baú` : `${emoji("upload")} Retirada do baú`)
    .addFields(
      { name: "Item", value: `${item.emoji ?? emoji("product")} ${item.name}`, inline: true },
      { name: "Quantidade", value: `${mode === "deposit" ? "+" : "-"}${quantity} ${item.unit}`, inline: true },
      { name: "Estoque agora", value: `${updated.quantity} ${item.unit}`, inline: true },
      { name: "Membro", value: `${interaction.user}`, inline: true },
      { name: "Observação", value: note ?? "—", inline: true },
    )
    .setFooter({ text: cfg.factionName })
    .setTimestamp();

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed] });

  if (item.minQuantity > 0 && updated.quantity <= item.minQuantity) {
    await alertLowStock(interaction.client, cfg, item.name, updated.quantity, item.unit);
  }
}

/* -------------------------------------------------------------------------- */
/* Comandos                                                                   */
/* -------------------------------------------------------------------------- */

export async function executeEstoque(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  return interaction.editReply({ embeds: [await buildStockEmbed(interaction.guild, cfg)] });
}

export async function executeBauConfig(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "manager", "configurar o baú"))) return;

  const name = interaction.options.getString("item", true).trim();
  const minimum = interaction.options.getInteger("minimo") ?? 0;
  const unit = interaction.options.getString("unidade")?.trim() || "un";
  const emojiInput = interaction.options.getString("emoji")?.trim() || null;
  const initial = interaction.options.getInteger("quantidade") ?? 0;

  const existing = await prisma.stockItem.findUnique({
    where: { guildId_name: { guildId: interaction.guild.id, name } },
  });

  const item = await prisma.stockItem.upsert({
    where: { guildId_name: { guildId: interaction.guild.id, name } },
    create: { guildId: interaction.guild.id, name, minQuantity: minimum, unit, emoji: emojiInput, quantity: initial },
    update: { minQuantity: minimum, unit, emoji: emojiInput ?? undefined, ...(initial > 0 ? { quantity: initial } : {}) },
  });

  return interaction.editReply({
    embeds: [
      factionEmbed(interaction.guild, cfg, {
        title: existing ? `${emoji("product")} Item atualizado` : `${emoji("product")} Item cadastrado`,
        description: [
          `**Item:** ${item.emoji ?? emoji("product")} ${item.name}`,
          `**Estoque:** ${item.quantity} ${item.unit}`,
          `**Mínimo:** ${item.minQuantity || "—"}`,
          "",
          "Use `/estoque` para ver o baú completo.",
        ].join("\n"),
        color: "success",
      }),
    ],
  });
}
