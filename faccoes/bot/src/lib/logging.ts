import { ChannelType, type Client, type EmbedBuilder, type MessageCreateOptions } from "discord.js";

export async function sendLog(
  client: Client,
  channelId: string | null | undefined,
  payload: { embeds?: EmbedBuilder[]; content?: string; files?: MessageCreateOptions["files"] },
): Promise<void> {
  if (!channelId) return;
  try {
    const channel = await client.channels.fetch(channelId);
    if (!channel || (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)) return;
    await channel.send({ content: payload.content, embeds: payload.embeds, files: payload.files });
  } catch (error) {
    console.error(`[log] falha ao enviar log no canal ${channelId}:`, error);
  }
}
