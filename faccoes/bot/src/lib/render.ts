import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  EmbedBuilder,
  SeparatorBuilder,
  TextDisplayBuilder,
} from "discord.js";
import { parseVariables, type VariableContext } from "./parseVariables";
import type { ButtonStyleName, PanelConfig, PanelType } from "./panelTemplate";

/** Converte #RRGGBB / RRGGBB / 0xRRGGBB em número, com fallback seguro. */
export function parseColor(input: string | null | undefined, fallback = 0x5865f2): number {
  if (!input) return fallback;
  const cleaned = input.trim().replace(/^#/, "").replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return fallback;
  return parseInt(cleaned, 16);
}

/** Aceita unicode, <:nome:id> e <a:nome:id>. Devolve undefined se vazio. */
export function parseEmoji(input: string | null | undefined): string | undefined {
  if (!input) return undefined;
  const value = input.trim();
  if (!value) return undefined;
  if (/^<a?:[a-zA-Z0-9_]{2,32}:\d{15,25}>$/.test(value)) return value;
  // unicode (até 8 code units cobre emoji composto)
  return Array.from(value).length <= 8 ? value : undefined;
}

const STYLES: Record<ButtonStyleName, ButtonStyle> = {
  Primary: ButtonStyle.Primary,
  Secondary: ButtonStyle.Secondary,
  Success: ButtonStyle.Success,
  Danger: ButtonStyle.Danger,
};

export function toButtonStyle(name: string | undefined): ButtonStyle {
  if (name && name in STYLES) return STYLES[name as ButtonStyleName];
  return ButtonStyle.Primary;
}

export function isValidUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/** Monta o Embed já com variáveis resolvidas e campos inválidos descartados. */
export function buildEmbed(
  config: PanelConfig,
  ctx: VariableContext,
  guildFallback: { name: string; iconUrl?: string | null },
): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(parseVariables(config.embed.title, ctx).slice(0, 256) || "Painel")
    .setDescription(parseVariables(config.embed.description, ctx).slice(0, 4000) || "​")
    .setColor(parseColor(config.embed.colorHex));

  const banner = parseVariables(config.embed.bannerUrl, ctx);
  if (isValidUrl(banner)) embed.setImage(banner);

  const thumb = parseVariables(config.embed.thumbnailUrl, ctx) || guildFallback.iconUrl || "";
  if (isValidUrl(thumb)) embed.setThumbnail(thumb);

  const footer = parseVariables(config.embed.footerText, ctx);
  if (footer) embed.setFooter({ text: footer.slice(0, 2048) });

  return embed;
}

/** Embed da mensagem no privado (null quando a DM está desligada). */
export function buildDmEmbed(
  config: PanelConfig,
  ctx: VariableContext,
  guildFallback: { name: string; iconUrl?: string | null },
): EmbedBuilder | null {
  const dm = config.dm;
  if (!dm?.enabled) return null;

  return buildEmbed(
    {
      ...config,
      embed: {
        title: dm.title || `Mensagem de ${guildFallback.name}`,
        description: dm.description,
        colorHex: dm.colorHex,
        bannerUrl: "",
        thumbnailUrl: dm.thumbnailUrl,
        footerText: dm.footerText,
      },
    },
    ctx,
    guildFallback,
  );
}

/** Envia a DM do módulo; devolve false quando o membro está com DMs fechadas. */
export async function sendPanelDm(
  user: { send: (payload: { embeds: EmbedBuilder[] }) => Promise<unknown> },
  config: PanelConfig,
  ctx: VariableContext,
  guildFallback: { name: string; iconUrl?: string | null },
): Promise<boolean> {
  const embed = buildDmEmbed(config, ctx, guildFallback);
  if (!embed) return false;
  try {
    await user.send({ embeds: [embed] });
    return true;
  } catch {
    return false;
  }
}

export function buildPanelButton(config: PanelConfig, customId: string): ButtonBuilder {
  const button = new ButtonBuilder()
    .setCustomId(customId)
    .setLabel(config.button.label.slice(0, 80) || "Abrir")
    .setStyle(toButtonStyle(config.button.style));

  const emoji = parseEmoji(config.button.emoji);
  if (emoji) button.setEmoji(emoji);
  return button;
}

/**
 * Componentes V2 (opt-in): um Container com acento, textos e o botão.
 * Discord exige a flag IsComponentsV2 e proíbe embeds junto — por isso os dois
 * caminhos são mutuamente exclusivos.
 */
export function buildContainerPanel(config: PanelConfig, ctx: VariableContext, customId: string): ContainerBuilder {
  const title = parseVariables(config.embed.title, ctx).slice(0, 256) || "Painel";
  const description = parseVariables(config.embed.description, ctx).slice(0, 4000) || "​";

  const container = new ContainerBuilder().setAccentColor(parseColor(config.embed.colorHex));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`## ${title}`));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(description));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true));

  const footer = parseVariables(config.embed.footerText, ctx);
  if (footer) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footer.slice(0, 256)}`));

  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(buildPanelButton(config, customId)),
  );
  return container;
}

export function panelCustomId(type: PanelType): string {
  return `panel:${type.toLowerCase()}`;
}
