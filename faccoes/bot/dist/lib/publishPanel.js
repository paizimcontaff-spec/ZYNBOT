"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.publishPanel = publishPanel;
const discord_js_1 = require("discord.js");
const guild_1 = require("./guild");
const panelTemplate_1 = require("./panelTemplate");
const render_1 = require("./render");
const prisma_1 = require("./prisma");
/**
 * Envia (ou reenvia) o painel no canal configurado e guarda channelId/messageId
 * para que o site e o bot apontem sempre para a mesma mensagem.
 */
async function publishPanel(client, guild, type, channelIdOverride) {
    const dbGuild = await (0, guild_1.ensureGuild)(guild);
    const { record, config } = await (0, panelTemplate_1.getPanel)(guild.id, type);
    const channelId = channelIdOverride ?? record?.channelId ?? null;
    if (!channelId) {
        return { ok: false, error: "Nenhum canal definido para este painel." };
    }
    const channel = (await client.channels.fetch(channelId).catch(() => null)) ?? null;
    if (!channel || (channel.type !== discord_js_1.ChannelType.GuildText && channel.type !== discord_js_1.ChannelType.GuildAnnouncement)) {
        return { ok: false, error: "Canal inválido ou sem permissão de envio." };
    }
    const textChannel = channel;
    const ctx = (0, guild_1.guildContext)(guild, dbGuild);
    const customId = (0, render_1.panelCustomId)(type);
    // Remove a mensagem anterior para não duplicar painéis.
    if (record?.messageId) {
        await textChannel.messages.delete(record.messageId).catch(() => null);
    }
    let messageId;
    if (dbGuild.useComponentsV2) {
        const container = (0, render_1.buildContainerPanel)(config, ctx, customId);
        const sent = await textChannel.send({
            components: [container],
            flags: discord_js_1.MessageFlags.IsComponentsV2,
        });
        messageId = sent.id;
    }
    else {
        const embed = (0, render_1.buildEmbed)(config, ctx, { name: guild.name, iconUrl: guild.iconURL() });
        const row = new discord_js_1.ActionRowBuilder().addComponents((0, render_1.buildPanelButton)(config, customId));
        const sent = await textChannel.send({ embeds: [embed], components: [row] });
        messageId = sent.id;
    }
    await prisma_1.prisma.panel.upsert({
        where: { guildId_type: { guildId: guild.id, type } },
        create: { guildId: guild.id, type, config: JSON.stringify(config), channelId, messageId },
        update: { channelId, messageId },
    });
    return { ok: true, messageId };
}
//# sourceMappingURL=publishPanel.js.map