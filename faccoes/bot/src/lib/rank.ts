import type { GuildMember } from "discord.js";
import type { Guild, RankRole } from "@prisma/client";
import { prisma } from "./prisma";

/** Escada de cargos da facção, do menor nível para o maior. */
export async function getLadder(guildId: string): Promise<RankRole[]> {
  return prisma.rankRole.findMany({ where: { guildId }, orderBy: [{ level: "asc" }, { name: "asc" }] });
}

/** Cargo atual do membro (o mais alto da escada que ele possui). */
export async function getCurrentRank(member: GuildMember, guildId: string): Promise<RankRole | null> {
  const ladder = await getLadder(guildId);
  return ladder
    .filter((rank) => member.roles.cache.has(rank.roleId))
    .sort((a, b) => b.level - a.level)[0] ?? null;
}

export function nextRank(ladder: RankRole[], current: RankRole | null, direction: 1 | -1): RankRole | null {
  const sorted = [...ladder].sort((a, b) => a.level - b.level);
  if (sorted.length === 0) return null;
  if (!current) return direction === 1 ? sorted[0] ?? null : null;
  const index = sorted.findIndex((rank) => rank.id === current.id);
  if (index < 0) return sorted[0] ?? null;
  return sorted[index + direction] ?? null;
}

/** `[Cargo] Nome | ID` — corta em 32 caracteres (limite do Discord). */
export function buildNickname(params: {
  rankName?: string | null;
  rpName?: string | null;
  rpId?: string | null;
  fallbackName: string;
}): string {
  const name = (params.rpName || params.fallbackName).trim();
  const id = (params.rpId || "").trim();
  const rank = (params.rankName || "").trim();
  const suffix = id ? ` | ${id}` : "";
  const prefix = rank ? `[${rank}] ` : "";
  return `${prefix}${name}${suffix}`.slice(0, 32);
}

/**
 * Aplica um cargo da escada ao membro: remove os outros cargos da escada,
 * adiciona o novo (+ cargo inicial), atualiza o apelido e o banco.
 */
export async function applyRank(
  member: GuildMember,
  params: {
    ladder: RankRole[];
    target: RankRole | null;
    cfg: Guild | null;
    rpName?: string | null;
    rpId?: string | null;
  },
): Promise<string> {
  const { ladder, target, cfg } = params;
  const remove = ladder.filter((rank) => rank.roleId !== target?.roleId).map((rank) => rank.roleId);
  if (remove.length > 0) {
    await member.roles.remove([...new Set(remove)], "Alteração de hierarquia").catch(() => null);
  }

  const add = [target?.roleId, cfg?.initialRoleId].filter((id): id is string => Boolean(id));
  if (add.length > 0) {
    await member.roles.add([...new Set(add)], "Alteração de hierarquia").catch(() => null);
  }

  const nickname = buildNickname({
    rankName: target?.name ?? null,
    rpName: params.rpName ?? null,
    rpId: params.rpId ?? null,
    fallbackName: member.user.username,
  });
  await member.setNickname(nickname, "Hierarquia da facção").catch(() => null);

  await prisma.member.upsert({
    where: { guildId_userId: { guildId: member.guild.id, userId: member.id } },
    create: { guildId: member.guild.id, userId: member.id, rpName: params.rpName ?? null, rpId: params.rpId ?? null },
    update: { rpName: params.rpName ?? undefined, rpId: params.rpId ?? undefined },
  });

  return nickname;
}

/** Remove TODOS os cargos da facção (escada + inicial + membro/aprovado). */
export async function clearFactionRoles(member: GuildMember, ladder: RankRole[], cfg: Guild | null): Promise<void> {
  const ids = [
    ...ladder.map((rank) => rank.roleId),
    cfg?.initialRoleId,
    cfg?.memberRoleId,
    cfg?.approvedRoleId,
  ].filter((id): id is string => Boolean(id));
  if (ids.length > 0) {
    await member.roles.remove([...new Set(ids)], "Exoneração (PD)").catch(() => null);
  }
}
