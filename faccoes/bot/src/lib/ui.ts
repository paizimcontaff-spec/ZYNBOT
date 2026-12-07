import { EmbedBuilder, type Guild as DjsGuild } from "discord.js";
import type { Guild } from "@prisma/client";
import { emoji } from "./emojis";

/** Paleta única do bot — todo embed nasce daqui. */
export const COLORS = {
  primary: 0xff8a1f,
  success: 0x57f287,
  danger: 0xed4245,
  warning: 0xfee75c,
  info: 0x5865f2,
  neutral: 0x2b2d31,
} as const;

export type ColorName = keyof typeof COLORS;

export function hexToInt(hex: string): number {
  const clean = hex.replace("#", "").trim();
  const value = Number.parseInt(clean, 16);
  return Number.isFinite(value) ? value : COLORS.primary;
}

/**
 * Embed padrão do bot: cor da paleta (ou cor de destaque da facção),
 * rodapé com nome da facção e timestamp automático.
 */
export function factionEmbed(
  guild: Pick<DjsGuild, "name"> | null,
  cfg: Pick<Guild, "factionName" | "footerText"> | null,
  options: {
    title?: string;
    description?: string;
    color?: ColorName | number | string;
    footer?: string;
    thumbnailUrl?: string | null;
    author?: { name: string; iconURL?: string | null };
  },
): EmbedBuilder {
  const embed = new EmbedBuilder();
  const color =
    typeof options.color === "number"
      ? options.color
      : typeof options.color === "string"
        ? hexToInt(options.color)
        : COLORS[options.color ?? "primary"];

  embed.setColor(color);
  if (options.title) embed.setTitle(options.title.slice(0, 256));
  if (options.description) embed.setDescription(options.description.slice(0, 4000));
  if (options.thumbnailUrl) embed.setThumbnail(options.thumbnailUrl);
  if (options.author) embed.setAuthor({ name: options.author.name, iconURL: options.author.iconURL ?? undefined });

  const footer = options.footer ?? cfg?.footerText ?? "{faccao_nome} • {guild_name}";
  embed.setFooter({
    text: footer
      .replaceAll("{faccao_nome}", cfg?.factionName ?? guild?.name ?? "Facção")
      .replaceAll("{guild_name}", guild?.name ?? "")
      .slice(0, 2048),
  });
  embed.setTimestamp(new Date());
  return embed;
}

export function okEmbed(guild: Pick<DjsGuild, "name"> | null, cfg: Pick<Guild, "factionName" | "footerText"> | null, description: string, title = "Concluído") {
  return factionEmbed(guild, cfg, { title: `${emoji("confirm")} ${title}`, description, color: "success" });
}

export function errEmbed(guild: Pick<DjsGuild, "name"> | null, cfg: Pick<Guild, "factionName" | "footerText"> | null, description: string, title = "Não foi possível") {
  return factionEmbed(guild, cfg, { title: `${emoji("warning")} ${title}`, description, color: "danger" });
}

export function money(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Converte "1.500,50" ou "1500.50" ou "1500" em centavos. */
export function parseMoneyToCents(input: string): number | null {
  const raw = input.replace(/[^\d.,-]/g, "").trim();
  if (!raw) return null;
  let normalized = raw;
  if (raw.includes(",")) normalized = raw.replace(/\./g, "").replace(",", ".");
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 100);
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Junta linhas respeitando o limite de 1024 caracteres de um field. */
export function fieldValue(lines: string[], limit = 1024): string {
  const text = lines.filter(Boolean).join("\n");
  if (text.length <= limit) return text || "—";
  let cut = text.slice(0, limit - 20);
  const lastBreak = cut.lastIndexOf("\n");
  if (lastBreak > 0) cut = cut.slice(0, lastBreak);
  return `${cut}\n… e mais ${lines.length} registro(s).`;
}
