import {
  ActionRowBuilder,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type GuildMember,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
  type TextChannel,
} from "discord.js";
import { ensureGuild, guildContext, memberContext } from "../lib/guild";
import { getPanel } from "../lib/panelTemplate";
import { parseVariables } from "../lib/parseVariables";
import { progressBar, weekKey } from "../lib/format";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { requireAccess } from "../lib/permissions";
import { factionEmbed, fieldValue } from "../lib/ui";
import { emoji } from "../lib/emojis";

const PROOF_TIMEOUT_MS = 60_000;

function hasImage(message: { attachments: { some: (fn: (a: { contentType?: string | null; url: string }) => boolean) => boolean } }): boolean {
  return message.attachments.some(
    (attachment) => attachment.contentType?.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(attachment.url),
  );
}

export async function openFarmDeliver(interaction: ButtonInteraction) {
  if (!interaction.guild) return;
  const items = await prisma.farmItem.findMany({
    where: { guildId: interaction.guild.id, active: true },
    orderBy: { name: "asc" },
  });

  if (items.length === 0) {
    return interaction.reply({
      content: `${emoji("warning")} Nenhum item de farm cadastrado. A gerência pode adicionar em \`/config-metas\` ou \`/configurar\` → Itens de Farm.`,
      ephemeral: true,
    });
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId("farm:item")
    .setPlaceholder("Escolha o item entregue")
    .addOptions(
      items.slice(0, 25).map((item) => ({
        label: item.name.slice(0, 100),
        value: item.id,
        emoji: item.emoji ?? undefined,
        description: `${item.pointsPerUnit} ponto(s) por ${item.unit}`.slice(0, 100),
      })),
    );

  await interaction.reply({
    content: "Selecione o item que você entregou:",
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
    ephemeral: true,
  });
}

export async function handleFarmItemSelect(interaction: StringSelectMenuInteraction) {
  const itemId = interaction.values[0];
  if (!itemId) return;
  const item = await prisma.farmItem.findUnique({ where: { id: itemId } });
  if (!item) return interaction.reply({ content: "Item não encontrado.", ephemeral: true });

  const modal = new ModalBuilder().setCustomId(`farm:deliver:modal:${item.id}`).setTitle(`Entrega — ${item.name}`);
  modal.addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder()
        .setCustomId("quantity")
        .setLabel(`Quantidade (${item.unit})`)
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(10)
        .setPlaceholder("ex: 250"),
    ),
  );

  await interaction.showModal(modal);
}

/**
 * Modal → pede o PRINT no canal (60s) → só então registra a entrega.
 * Sem print não existe entrega: nada é somado na meta.
 */
export async function handleFarmModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });

  const itemId = interaction.customId.split(":")[3];
  if (!itemId) return interaction.editReply({ content: "Item inválido." });

  const item = await prisma.farmItem.findUnique({ where: { id: itemId } });
  if (!item) return interaction.editReply({ content: "Item não encontrado." });

  const raw = interaction.fields.getTextInputValue("quantity").replace(/[^\d]/g, "");
  const quantity = Number.parseInt(raw, 10);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return interaction.editReply({ content: "Quantidade inválida. Use apenas números." });
  }

  const guild = interaction.guild;
  const cfg = await ensureGuild(guild);
  const channel = interaction.channel as TextChannel | null;

  if (!channel || !channel.isTextBased() || channel.isDMBased()) {
    return interaction.editReply({ content: "Não consegui validar o print neste canal. Use o painel dentro de um canal de texto do servidor." });
  }

  await interaction.editReply({
    content:
      `${emoji("photo")} **Print obrigatório**\n\nEnvie **agora**, neste canal, a imagem comprovando o farm de ` +
      `**${quantity} ${item.unit} de ${item.name}**.\n\nVocê tem **60 segundos** — sem print a entrega não é registrada.`,
  });

  let proofUrl: string;
  try {
    const collected = await channel.awaitMessages({
      filter: (message) => message.author.id === interaction.user.id && hasImage(message),
      max: 1,
      time: PROOF_TIMEOUT_MS,
      errors: ["time"],
    });
    const message = collected.first();
    const attachment = message?.attachments.find(
      (a) => a.contentType?.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(a.url),
    );
    if (!attachment) throw new Error("sem anexo");
    proofUrl = attachment.url;
  } catch {
    return interaction.editReply({
      content: `⏱️ **Tempo esgotado.** Nenhum print foi enviado em 60 segundos, então a entrega de ${quantity} ${item.unit} de ${item.name} **não foi registrada**.`,
    });
  }

  const { config } = await getPanel(guild.id, "FARM");
  const points = quantity * item.pointsPerUnit;

  await prisma.farmEntry.create({
    data: {
      guildId: guild.id,
      userId: interaction.user.id,
      itemId: item.id,
      quantity,
      points,
      proofUrl,
      weekKey: weekKey(),
    },
  });

  await prisma.member.upsert({
    where: { guildId_userId: { guildId: guild.id, userId: interaction.user.id } },
    create: { guildId: guild.id, userId: interaction.user.id, totalPoints: points },
    update: { totalPoints: { increment: points } },
  });

  const week = weekKey();
  const totals = await prisma.farmEntry.aggregate({
    where: { guildId: guild.id, weekKey: week },
    _sum: { points: true },
  });
  const total = totals._sum.points ?? 0;

  const ctx = guildContext(guild, cfg, {
    ...memberContext(interaction.member as GuildMember),
    categoria: `${quantity} ${item.unit} de ${item.name}`,
  });

  await interaction.editReply({
    content:
      parseVariables(config.messages.welcome ?? "", ctx) +
      `\n**+${points} pontos** · Meta semanal: ${total}/${cfg.weeklyGoalPoints}\n${progressBar(total, cfg.weeklyGoalPoints)}`,
  });

  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle(parseVariables(config.messages.logTitle ?? "Nova entrega de farm", ctx))
    .setImage(proofUrl)
    .addFields(
      { name: "Membro", value: `${interaction.user}`, inline: true },
      { name: "Item", value: item.name, inline: true },
      { name: "Quantidade", value: `${quantity} ${item.unit}`, inline: true },
      { name: "Pontos", value: `+${points}`, inline: true },
      { name: "Progresso da meta", value: progressBar(total, cfg.weeklyGoalPoints) },
    )
    .setTimestamp();

  await sendLog(interaction.client, cfg.farmLogChannelId ?? cfg.logChannelId, { embeds: [embed] });

  if (cfg.rankingChannelId) {
    await refreshRanking(interaction.client, guild.id, cfg.rankingChannelId, cfg.factionName, cfg.weeklyGoalPoints);
  }
}

/** Ranking semanal em tempo real (top 10) + progresso da meta. */
export async function buildRanking(guildId: string, factionName: string, goal: number, week = weekKey()) {
  const grouped = await prisma.farmEntry.groupBy({
    by: ["userId"],
    where: { guildId, weekKey: week },
    _sum: { points: true },
    orderBy: { _sum: { points: "desc" } },
    take: 10,
  });

  const total = grouped.reduce((acc, row) => acc + (row._sum.points ?? 0), 0);
  const medals = [`${emoji("medal1")}`, `${emoji("medal2")}`, `${emoji("medal3")}`];

  const lines = grouped.map((row, index) => {
    const medal = medals[index] ?? `**${index + 1}.**`;
    return `${medal} <@${row.userId}> — **${row._sum.points ?? 0}** pts`;
  });

  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${emoji("trophy")} Ranking de Farm — ${factionName}`)
    .setDescription(lines.length ? lines.join("\n") : "_Nenhuma entrega registrada nesta semana ainda._")
    .addFields({ name: `Meta da semana (${week})`, value: `${progressBar(total, goal)}\n**${total}** / ${goal} pts` })
    .setTimestamp();
}

export async function refreshRanking(
  client: ButtonInteraction["client"],
  guildId: string,
  channelId: string,
  factionName: string,
  goal: number,
) {
  const embed = await buildRanking(guildId, factionName, goal);
  await sendLog(client, channelId, { embeds: [embed] });
}

/** /minha-meta — progresso individual com barra visual. */
export async function executeMinhaMeta(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);

  const week = weekKey();
  const [mine, faction] = await Promise.all([
    prisma.farmEntry.aggregate({
      where: { guildId: interaction.guild.id, userId: interaction.user.id, weekKey: week },
      _sum: { points: true, quantity: true },
      _count: true,
    }),
    prisma.farmEntry.aggregate({
      where: { guildId: interaction.guild.id, weekKey: week },
      _sum: { points: true },
    }),
  ]);

  const points = mine._sum.points ?? 0;
  const goal = cfg.weeklyGoalPoints;

  const embed = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("target")} Minha meta — ${week}`,
    description: `${interaction.user}, sua entrega desta semana:`,
    color: points >= goal && goal > 0 ? "success" : "primary",
  }).addFields(
    { name: "Seus pontos", value: `**${points}** / ${goal || "sem meta"}`, inline: true },
    { name: "Entregas", value: `${mine._count}`, inline: true },
    { name: "Itens entregues", value: `${mine._sum.quantity ?? 0}`, inline: true },
    { name: "Seu progresso", value: progressBar(points, goal) },
    { name: "Progresso da facção", value: `${progressBar(faction._sum.points ?? 0, goal)} · ${faction._sum.points ?? 0} pts` },
  );

  return interaction.editReply({ embeds: [embed] });
}

/** /config-metas — meta semanal + cadastro rápido de item de farm. */
export async function executeConfigMetas(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "manager", "configurar metas"))) return;

  const goal = interaction.options.getInteger("meta");
  const itemName = interaction.options.getString("item")?.trim();
  const points = interaction.options.getInteger("pontos");
  const unit = interaction.options.getString("unidade")?.trim() || "un";

  if (goal !== null) {
    await prisma.guild.update({ where: { id: interaction.guild.id }, data: { weeklyGoalPoints: goal } });
  }

  if (itemName && points !== null) {
    const existing = await prisma.farmItem.findFirst({
      where: { guildId: interaction.guild.id, name: itemName },
    });
    if (existing) {
      await prisma.farmItem.update({ where: { id: existing.id }, data: { pointsPerUnit: points, unit } });
    } else {
      await prisma.farmItem.create({
        data: { guildId: interaction.guild.id, name: itemName, pointsPerUnit: points, unit },
      });
    }
  }

  const items = await prisma.farmItem.findMany({ where: { guildId: interaction.guild.id }, orderBy: { name: "asc" } });

  return interaction.editReply({
    embeds: [
      factionEmbed(interaction.guild, cfg, {
        title: `${emoji("target")} Metas configuradas`,
        description: `**Meta semanal:** ${goal ?? cfg.weeklyGoalPoints} pontos`,
        color: "success",
      }).addFields({
        name: "Itens de farm",
        value: fieldValue(items.map((i) => `• ${i.emoji ?? "▫️"} **${i.name}** — ${i.pointsPerUnit} pt/${i.unit}`)),
      }),
    ],
  });
}

/** /fechar-semana — relatório de quem bateu ou não a meta (a semana rola sozinha). */
export async function executeWeekClose(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "manager", "fechar a semana"))) return;

  const week = weekKey();
  const grouped = await prisma.farmEntry.groupBy({
    by: ["userId"],
    where: { guildId: interaction.guild.id, weekKey: week },
    _sum: { points: true },
  });

  const goal = cfg.weeklyGoalPoints;
  const rows = grouped
    .map((row) => ({ userId: row.userId, points: row._sum.points ?? 0 }))
    .sort((a, b) => b.points - a.points);

  const hit = rows.filter((row) => goal > 0 && row.points >= goal);
  const missed = rows.filter((row) => goal <= 0 || row.points < goal);
  const total = rows.reduce((acc, row) => acc + row.points, 0);

  const embed = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("stats")} Fechamento da semana ${week}`,
    description:
      `Meta individual: **${goal} pts**\nTotal da facção: **${total} pts**\n\n` +
      "_A contagem é por semana: na próxima segunda-feira o ranking recomeça automaticamente._",
    color: hit.length > 0 ? "success" : "warning",
  }).addFields(
    { name: `${emoji("confirm")} Bateram a meta (${hit.length})`, value: fieldValue(hit.map((r) => `<@${r.userId}> — ${r.points} pts`)) },
    { name: `${emoji("cancel")} Não bateram (${missed.length})`, value: fieldValue(missed.map((r) => `<@${r.userId}> — ${r.points} pts`)) },
  );

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.farmLogChannelId ?? cfg.logChannelId, { embeds: [embed] });
  if (cfg.rankingChannelId) {
    await refreshRanking(interaction.client, interaction.guild.id, cfg.rankingChannelId, cfg.factionName, cfg.weeklyGoalPoints);
  }
}

/** /ranking-farm — alias público do ranking. */
export async function executeRankingFarm(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  return interaction.editReply({ embeds: [await buildRanking(interaction.guild.id, cfg.factionName, cfg.weeklyGoalPoints)] });
}
