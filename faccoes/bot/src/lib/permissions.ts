import type { GuildMember, RepliableInteraction } from "discord.js";
import type { Guild } from "@prisma/client";
import { emoji } from "./emojis";

/**
 * Níveis de acesso do bot:
 * - leader  → dono do servidor / Administrator / ManageGuild
 * - manager → cargo de gerência configurado
 * - staff   → cargo staff configurado
 * - member  → cargo de membro ou aprovado
 */
export type Access = "leader" | "manager" | "staff" | "member";
export type RequiredAccess = Access;

const WEIGHT: Record<Access, number> = { leader: 4, manager: 3, staff: 2, member: 1 };

export const ACCESS_LABELS: Record<Access, string> = {
  leader: "líder/administrador",
  manager: "gerência",
  staff: "staff",
  member: "membro",
};

/** Maior nível que o membro possui (null = nenhum). */
export function resolveAccess(member: GuildMember | null | undefined, cfg: Guild | null): Access | null {
  if (!member) return null;
  if (member.permissions.has("Administrator") || member.permissions.has("ManageGuild")) return "leader";
  if (member.guild.ownerId === member.id) return "leader";
  const roleAccess: Array<[string | null | undefined, Access]> = [
    [cfg?.managerRoleId, "manager"],
    [cfg?.staffRoleId, "staff"],
    [cfg?.memberRoleId, "member"],
    [cfg?.approvedRoleId, "member"],
  ];
  let best: Access | null = null;
  for (const [roleId, access] of roleAccess) {
    if (!roleId || !member.roles.cache.has(roleId)) continue;
    if (!best || WEIGHT[access] > WEIGHT[best]) best = access;
  }
  return best;
}

export function hasAccess(member: GuildMember | null | undefined, cfg: Guild | null, min: RequiredAccess): boolean {
  const access = resolveAccess(member, cfg);
  if (!access) return false;
  return WEIGHT[access] >= WEIGHT[min];
}

/**
 * Garante o nível mínimo. Se não tiver, responde em ephemeral e retorna false.
 * Use sempre antes de qualquer alteração de dados sensíveis.
 */
export async function requireAccess(
  interaction: RepliableInteraction,
  cfg: Guild | null,
  min: RequiredAccess,
  action = "usar este comando",
): Promise<boolean> {
  const member = interaction.member as GuildMember | null;
  if (hasAccess(member, cfg, min)) return true;

  const payload = {
    content: `${emoji("forbidden")} Você precisa ser **${ACCESS_LABELS[min]}** ou superior para ${action}.`,
    ephemeral: true as const,
  };
  if (interaction.deferred || interaction.replied) await interaction.followUp(payload).catch(() => null);
  else await interaction.reply(payload).catch(() => null);
  return false;
}

/** Garante que o alvo é membro da facção (tem cargo de membro/aprovado ou está na escada). */
export function isFactionMember(member: GuildMember | null, cfg: Guild | null): boolean {
  return resolveAccess(member, cfg) !== null;
}
