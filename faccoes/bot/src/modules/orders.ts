import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type GuildMember,
} from "discord.js";
import type { Guild, Order } from "@prisma/client";
import { ensureGuild } from "../lib/guild";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { requireAccess } from "../lib/permissions";
import { factionEmbed, money, parseMoneyToCents } from "../lib/ui";
import { protocol } from "../lib/format";
import { emoji } from "../lib/emojis";

function orderEmbed(guild: { name: string }, cfg: Guild, order: Order) {
  let items: Array<{ name: string; quantity: number; unitPrice: number }> = [];
  try {
    const parsed = JSON.parse(order.items) as unknown;
    if (Array.isArray(parsed)) items = parsed as typeof items;
  } catch {
    items = [];
  }

  const statusLabel =
    order.status === "PRODUCTION" ? `${emoji("gear")} Em produção` : order.status === "DONE" ? `${emoji("dotGreen")} Entregue` : order.status === "CANCELLED" ? `${emoji("dotGrey")} Cancelada` : `${emoji("dotYellow")} Aguardando`;

  return factionEmbed(guild, cfg, {
    title: `${emoji("product")} Encomenda ${order.protocol}`,
    description: order.summary ?? "Pedido registrado pela facção.",
    color: order.status === "DONE" ? "success" : order.status === "CANCELLED" ? "neutral" : "primary",
  }).addFields(
    { name: "Cliente", value: `<@${order.userId}>`, inline: true },
    { name: "Status", value: statusLabel, inline: true },
    { name: "Parceria", value: order.partnership ? "sim" : "não", inline: true },
    { name: "Itens", value: items.map((i) => `• ${i.quantity}× ${i.name} — ${money(i.unitPrice * i.quantity)}`).join("\n") || "—" },
    { name: "Total", value: `**${money(order.totalCents)}**`, inline: true },
  );
}

function orderButtons(order: Order) {
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`order:prod:${order.id}`)
        .setLabel("Em Produção")
        .setEmoji(`${emoji("gear")}`)
        .setStyle(ButtonStyle.Primary)
        .setDisabled(order.status !== "OPEN"),
      new ButtonBuilder()
        .setCustomId(`order:deliver:${order.id}`)
        .setLabel("Entregue")
        .setEmoji(`${emoji("confirm")}`)
        .setStyle(ButtonStyle.Success)
        .setDisabled(order.status === "DONE" || order.status === "CANCELLED"),
    ),
  ];
}

/** /nova-encomenda — registra o pedido e publica os botões de status. */
export async function executeNovaEncomenda(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "staff", "criar encomendas"))) return;

  const client = interaction.options.getUser("cliente", true);
  const item = interaction.options.getString("item", true).trim();
  const quantity = interaction.options.getInteger("quantidade") ?? 1;
  const totalCents = parseMoneyToCents(interaction.options.getString("valor", true));
  if (totalCents === null || totalCents <= 0) {
    return interaction.editReply({ content: "Valor inválido. Use `1500` ou `1.500,00`." });
  }
  const partnership = interaction.options.getBoolean("parceria") ?? false;

  const order = await prisma.order.create({
    data: {
      guildId: interaction.guild.id,
      userId: client.id,
      protocol: protocol(),
      items: JSON.stringify([{ name: item, quantity, unitPrice: Math.round(totalCents / Math.max(1, quantity)) }]),
      partnership,
      totalCents,
      summary: `Encomenda criada por ${interaction.user.username}`,
      status: "OPEN",
      channelId: interaction.channelId,
    },
  });

  const embed = orderEmbed(interaction.guild, cfg, order);
  await interaction.editReply({ embeds: [embed], components: orderButtons(order) });

  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed] });
}

/** Botões "Em Produção" / "Entregue". */
export async function handleOrderStatus(interaction: ButtonInteraction, status: string, orderId: string) {
  if (!interaction.guild) return;
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "staff", "atualizar encomendas"))) return;

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order || order.guildId !== interaction.guild.id) {
    return interaction.reply({ content: "Encomenda não encontrada.", ephemeral: true });
  }

  const next = status === "prod" ? "PRODUCTION" : "DONE";
  const updated = await prisma.order.update({ where: { id: order.id }, data: { status: next } });

  await interaction.update({ embeds: [orderEmbed(interaction.guild, cfg, updated)], components: orderButtons(updated) });

  const label = next === "PRODUCTION" ? `${emoji("gear")} Em produção` : `${emoji("confirm")} Entregue`;
  await sendLog(interaction.client, cfg.logChannelId, {
    embeds: [
      factionEmbed(interaction.guild, cfg, {
        title: `${label} — ${order.protocol}`,
        description: `Encomenda de <@${order.userId}> atualizada por ${interaction.user}.\n**Total:** ${money(order.totalCents)}`,
        color: next === "DONE" ? "success" : "primary",
      }),
    ],
  });

  const dm = await interaction.client.users.fetch(order.userId).catch(() => null);
  await dm
    ?.send({
      embeds: [
        factionEmbed(null, cfg, {
          title: `${emoji("product")} Encomenda ${order.protocol}`,
          description:
            next === "PRODUCTION"
              ? "Sua encomenda entrou em **produção**. Avisamos assim que estiver pronta."
              : "Sua encomenda foi **entregue**! Obrigado por negociar com a facção.",
          color: next === "DONE" ? "success" : "primary",
        }),
      ],
    })
    .catch(() => null);
}

/** /calculadora — preço com desconto de parceria e comissão do vendedor. */
export async function executeCalculadora(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "member", "usar a calculadora"))) return;

  const baseCents = parseMoneyToCents(interaction.options.getString("valor", true));
  if (baseCents === null || baseCents <= 0) {
    return interaction.reply({ content: "Valor inválido.", ephemeral: true });
  }

  const discount = Math.min(100, Math.max(0, interaction.options.getInteger("desconto") ?? 0));
  const commission = Math.min(100, Math.max(0, interaction.options.getInteger("comissao") ?? 0));
  const seller = (interaction.options.getMember("vendedor") as GuildMember | null) ?? (interaction.member as GuildMember);

  const finalCents = Math.round(baseCents * (1 - discount / 100));
  const commissionCents = Math.round(finalCents * (commission / 100));
  const factionCents = finalCents - commissionCents;

  const embed = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("calc")} Calculadora de venda`,
    description: `Cálculo do valor final, comissão e o que fica para a facção.`,
    color: "info",
  }).addFields(
    { name: "Valor cheio", value: money(baseCents), inline: true },
    { name: `Desconto (${discount}%)`, value: `- ${money(baseCents - finalCents)}`, inline: true },
    { name: "Valor final", value: `**${money(finalCents)}**`, inline: true },
    { name: `Comissão do vendedor (${commission}%)`, value: money(commissionCents), inline: true },
    { name: "Fica para a facção", value: money(factionCents), inline: true },
    { name: "Vendedor", value: seller ? `${seller}` : "—", inline: true },
  );

  return interaction.reply({ embeds: [embed], ephemeral: true });
}
