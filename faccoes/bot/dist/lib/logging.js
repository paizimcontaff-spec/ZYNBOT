"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendLog = sendLog;
const discord_js_1 = require("discord.js");
async function sendLog(client, channelId, payload) {
    if (!channelId)
        return;
    try {
        const channel = await client.channels.fetch(channelId);
        if (!channel || (channel.type !== discord_js_1.ChannelType.GuildText && channel.type !== discord_js_1.ChannelType.GuildAnnouncement))
            return;
        await channel.send({ content: payload.content, embeds: payload.embeds, files: payload.files });
    }
    catch (error) {
        console.error(`[log] falha ao enviar log no canal ${channelId}:`, error);
    }
}
//# sourceMappingURL=logging.js.map