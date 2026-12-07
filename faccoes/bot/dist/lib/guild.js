"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ensureGuild = ensureGuild;
exports.guildContext = guildContext;
exports.memberContext = memberContext;
exports.canConfigure = canConfigure;
const prisma_1 = require("./prisma");
const parseVariables_1 = require("./parseVariables");
async function ensureGuild(guild) {
    const iconUrl = guild.iconURL({ size: 256 });
    return prisma_1.prisma.guild.upsert({
        where: { id: guild.id },
        create: { id: guild.id, name: guild.name, iconUrl },
        update: { name: guild.name, iconUrl },
    });
}
function guildContext(guild, config, extra = {}) {
    return (0, parseVariables_1.makeContext)({
        guild_name: guild.name,
        faccao_nome: config?.factionName ?? guild.name,
        faccao_tag: config?.factionTag ?? "",
        ...extra,
    });
}
function memberContext(member, extra = {}) {
    return (0, parseVariables_1.makeContext)({
        user_id: member.id,
        username: member.user.username,
        user_mention: `<@${member.id}>`,
        ...extra,
    });
}
/** Cargos de gerência/administração que podem usar o /configurar. */
function canConfigure(member, config) {
    if (member.permissions.has("Administrator") || member.permissions.has("ManageGuild"))
        return true;
    const ids = [config?.managerRoleId, config?.staffRoleId].filter((id) => Boolean(id));
    return ids.some((id) => member.roles.cache.has(id));
}
//# sourceMappingURL=guild.js.map