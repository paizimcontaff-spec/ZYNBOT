import type { Guild as DjsGuild, GuildMember } from "discord.js";
import { prisma } from "./prisma";
import { makeContext, type VariableContext } from "./parseVariables";
import type { Guild } from "@prisma/client";

export async function ensureGuild(guild: DjsGuild): Promise<Guild> {
  const iconUrl = guild.iconURL({ size: 256 });
  return prisma.guild.upsert({
    where: { id: guild.id },
    create: { id: guild.id, name: guild.name, iconUrl },
    update: { name: guild.name, iconUrl },
  });
}

export function guildContext(
  guild: DjsGuild,
  config: Guild | null,
  extra: VariableContext = {},
): VariableContext {
  return makeContext({
    guild_name: guild.name,
    faccao_nome: config?.factionName ?? guild.name,
    faccao_tag: config?.factionTag ?? "",
    ...extra,
  });
}

export function memberContext(member: GuildMember, extra: VariableContext = {}): VariableContext {
  return makeContext({
    user_id: member.id,
    username: member.user.username,
    user_mention: `<@${member.id}>`,
    ...extra,
  });
}

/** Cargos de gerência/administração que podem usar o /configurar. */
export function canConfigure(member: GuildMember, config: Guild | null): boolean {
  if (member.permissions.has("Administrator") || member.permissions.has("ManageGuild")) return true;
  const ids = [config?.managerRoleId, config?.staffRoleId].filter((id): id is string => Boolean(id));
  return ids.some((id) => member.roles.cache.has(id));
}
