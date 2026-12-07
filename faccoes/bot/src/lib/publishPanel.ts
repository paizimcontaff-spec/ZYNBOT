import {
  ChannelType,
  MessageFlags,
  ActionRowBuilder,
  type ButtonBuilder,
  type Client,
  type Guild as DjsGuild,
  type TextChannel,
} from "discord.js";
import { ensureGuild, guildContext } from "./guild";
import { getPanel, type PanelType } from "./panelTemplate";
import { buildContainerPanel, buildEmbed, buildPanelButton, panelCustomId } from "./render";
import { prisma } from "./prisma";

export interface PublishResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Envia (ou reenvia) o painel no canal configurado e guarda channelId/messageId
 * para que o site e o bot apontem sempre para a mesma mensagem.
 */
export async function publishPanel(
  client: Client,
  guild: DjsGuild,
  type: PanelType,
  channelIdOverride?: string,
): Promise<PublishResult> {
  const dbGuild = await ensureGuild(guild);
  const { record, config } = await getPanel(guild.id, type);
  const channelId = channelIdOverride ?? record?.channelId ?? null;

  if (!channelId) {
    return { ok: false, error: "Nenhum canal definido para este painel." };
  }

  const channel = (await client.channels.fetch(channelId).catch(() => null)) ?? null;
  if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)) {
    return { ok: false, error: "Canal inválido ou sem permissão de envio." };
  }

  const textChannel = channel as TextChannel;
  const ctx = guildContext(guild, dbGuild);
  const customId = panelCustomId(type);

  // Remove a mensagem anterior para não duplicar painéis.
  if (record?.messageId) {
    await textChannel.messages.delete(record.messageId).catch(() => null);
  }

  let messageId: string;

  if (dbGuild.useComponentsV2) {
    const container = buildContainerPanel(config, ctx, customId);
    const sent = await textChannel.send({
      components: [container],
      flags: MessageFlags.IsComponentsV2,
    });
    messageId = sent.id;
  } else {
    const embed = buildEmbed(config, ctx, { name: guild.name, iconUrl: guild.iconURL() });
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(buildPanelButton(config, customId));
    const sent = await textChannel.send({ embeds: [embed], components: [row] });
    messageId = sent.id;
  }

  await prisma.panel.upsert({
    where: { guildId_type: { guildId: guild.id, type } },
    create: { guildId: guild.id, type, config: JSON.stringify(config), channelId, messageId },
    update: { channelId, messageId },
  });

  return { ok: true, messageId };
}
