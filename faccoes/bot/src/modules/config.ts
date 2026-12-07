import { ChannelType, EmbedBuilder, type ChatInputCommandInteraction } from "discord.js";
import { ensureGuild } from "../lib/guild";
import { prisma } from "../lib/prisma";
import { requireAccess } from "../lib/permissions";
import { factionEmbed, fieldValue } from "../lib/ui";
import { emoji } from "../lib/emojis";

/** /config-cargos — monta a escada de cargos (níveis) usada em /promover e /rebaixar. */
export async function executeConfigCargos(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "leader", "configurar cargos"))) return;

  const role = interaction.options.getRole("cargo");
  const level = interaction.options.getInteger("nivel");
  const label = interaction.options.getString("nome")?.trim();
  const remove = interaction.options.getBoolean("remover") ?? false;

  if (role && level !== null) {
    const name = label || role.name;
    await prisma.rankRole.upsert({
      where: { guildId_roleId: { guildId: interaction.guild.id, roleId: role.id } },
      create: { guildId: interaction.guild.id, roleId: role.id, name, level },
      update: { name, level },
    });
  } else if (role && remove) {
    await prisma.rankRole.deleteMany({ where: { guildId: interaction.guild.id, roleId: role.id } });
  } else if (!role) {
    const initialRole = interaction.options.getRole("cargo_inicial");
    if (initialRole) {
      await prisma.guild.update({ where: { id: interaction.guild.id }, data: { initialRoleId: initialRole.id } });
    }
  }

  const ladder = await prisma.rankRole.findMany({
    where: { guildId: interaction.guild.id },
    orderBy: { level: "asc" },
  });

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${emoji("roles")} Hierarquia da facção`)
    .setDescription(
      ladder.length
        ? "Do menor para o maior cargo. `/promover` sobe um degrau, `/rebaixar` desce."
        : "Nenhum cargo na escada ainda. Use `/config-cargos cargo:<@cargo> nivel:<1>` para começar.",
    )
    .addFields(
      { name: "Cargo inicial (set aprovado)", value: cfg.initialRoleId ? `<@&${cfg.initialRoleId}>` : "não definido", inline: true },
      { name: "Staff", value: cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : "não definido", inline: true },
      { name: "Gerência", value: cfg.managerRoleId ? `<@&${cfg.managerRoleId}>` : "não definido", inline: true },
      {
        name: "Escada",
        value: fieldValue(ladder.map((rank) => `\`${String(rank.level).padStart(2, "0")}\` <@&${rank.roleId}> — ${rank.name}`)),
      },
    )
    .setFooter({ text: cfg.factionName })
    .setTimestamp();

  return interaction.editReply({ embeds: [embed] });
}

/** /config-canais — everything do bot configurado sem tocar em código. */
export async function executeConfigCanais(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "leader", "configurar canais"))) return;

  const read = (name: string) => interaction.options.getChannel(name)?.id ?? null;

  const data = {
    logs: read("logs"),
    fichas: read("fichas"),
    farm: read("farm"),
    ranking: read("ranking"),
    ausencias: read("ausencias"),
    estoque: read("estoque"),
    caixa: read("caixa"),
    acoes: read("acoes"),
    tickets: read("tickets"),
    arquivo: read("arquivo"),
    ponto: read("ponto"),
  };

  const cleaned = {
    ...(data.logs ? { logChannelId: data.logs } : {}),
    ...(data.fichas ? { setReviewChannelId: data.fichas } : {}),
    ...(data.farm ? { farmLogChannelId: data.farm } : {}),
    ...(data.ranking ? { rankingChannelId: data.ranking } : {}),
    ...(data.ausencias ? { absenceChannelId: data.ausencias } : {}),
    ...(data.estoque ? { stockAlertChannelId: data.estoque } : {}),
    ...(data.caixa ? { cashLogChannelId: data.caixa } : {}),
    ...(data.acoes ? { actionCategoryId: data.acoes } : {}),
    ...(data.tickets ? { ticketCategoryId: data.tickets } : {}),
    ...(data.arquivo ? { ticketArchiveCategoryId: data.arquivo } : {}),
    ...(data.ponto ? { pontoChannelId: data.ponto } : {}),
  };
  if (Object.keys(cleaned).length > 0) {
    await prisma.guild.update({ where: { id: interaction.guild.id }, data: cleaned });
  }

  const updated = await ensureGuild(interaction.guild);
  const channelOr = (id: string | null) => (id ? `<#${id}>` : "não definido");

  const embed = factionEmbed(interaction.guild, updated, {
    title: `${emoji("folder")} Canais configurados`,
    description: Object.keys(cleaned).length
      ? "Os canais informados foram atualizados. Campos vazios foram mantidos."
      : "Nenhum canal novo informado.",
    color: Object.keys(cleaned).length ? "success" : "info",
  }).addFields(
    { name: "Logs", value: channelOr(updated.logChannelId), inline: true },
    { name: "Fichas/set", value: channelOr(updated.setReviewChannelId), inline: true },
    { name: "Farm", value: channelOr(updated.farmLogChannelId), inline: true },
    { name: "Ranking", value: channelOr(updated.rankingChannelId), inline: true },
    { name: "Ausências", value: channelOr(updated.absenceChannelId), inline: true },
    { name: "Alerta de estoque", value: channelOr(updated.stockAlertChannelId), inline: true },
    { name: "Caixa", value: channelOr(updated.cashLogChannelId), inline: true },
    { name: "Categoria das ações (voz)", value: updated.actionCategoryId ? `<#${updated.actionCategoryId}>` : "não definido", inline: true },
    { name: "Tickets", value: channelOr(updated.ticketCategoryId), inline: true },
  );

  if (updated.actionCategoryId) {
    const channel = await interaction.guild.channels.fetch(updated.actionCategoryId).catch(() => null);
    if (channel && channel.type !== ChannelType.GuildCategory) {
      embed.addFields({ name: `${emoji("warning")} Atenção`, value: "O ID de ações não é uma **categoria** — os canais de voz serão criados na raiz." });
    }
  }

  return interaction.editReply({ embeds: [embed] });
}
