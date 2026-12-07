import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type Guild,
  type GuildMember,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { buildEmbed } from "../lib/render";
import { canConfigure, ensureGuild, guildContext, memberContext } from "../lib/guild";
import {
  PANEL_LABELS,
  PANEL_TYPES,
  defaultPanelConfig,
  getPanel,
  messageKeys,
  savePanelConfig,
  type PanelConfig,
  type PanelType,
} from "../lib/panelTemplate";
import { publishPanel } from "../lib/publishPanel";
import { prisma } from "../lib/prisma";
import type { Guild as DbGuild } from "@prisma/client";
import { emoji } from "../lib/emojis";

const TYPE_BY_KEY: Record<string, PanelType> = {
  tickets: "TICKETS",
  set: "SET",
  farm: "FARM",
  ponto: "PONTO",
  encomendas: "ENCOMENDAS",
  bau: "BAU",
  ausencia: "AUSENCIA",
};

const EMOJI_BY_TYPE: Record<PanelType, string> = {
  TICKETS: emoji("ticket"),
  SET: `${emoji("list")}`,
  FARM: `${emoji("product")}`,
  PONTO: emoji("logs"),
  ENCOMENDAS: `${emoji("product")}`,
  BAU: emoji("database"),
  AUSENCIA: `${emoji("calendar")}`,
};

function isPanelType(value: string | undefined): value is PanelType {
  return typeof value === "string" && (PANEL_TYPES as string[]).includes(value);
}

function textInput(id: string, label: string, value: string, required: boolean) {
  return new ActionRowBuilder<TextInputBuilder>().addComponents(
    new TextInputBuilder()
      .setCustomId(id)
      .setLabel(label.slice(0, 45))
      .setStyle(TextInputStyle.Short)
      .setValue(value.slice(0, 400))
      .setRequired(required)
      .setMaxLength(400),
  );
}

function mainEmbed(guild: Guild, cfg: DbGuild, counts: { items: number; panels: number }) {
  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${emoji("gear")} Configuração da Facção`)
    .setDescription(
      `Painel administrativo de **${cfg.factionName}**.\n\n` +
        "Tudo que aparece nos painéis (texto, cor, emoji, botão, nome de canal) vem do banco — nada é fixo no código.",
    )
    .addFields(
      { name: "Cor de destaque", value: `\`${cfg.accentColor}\``, inline: true },
      { name: "Painéis configurados", value: `${counts.panels}/5`, inline: true },
      { name: "Itens de farm", value: `${counts.items}`, inline: true },
      { name: "Cargo staff", value: cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : "não definido", inline: true },
      { name: "Cargo gerência", value: cfg.managerRoleId ? `<@&${cfg.managerRoleId}>` : "não definido", inline: true },
      { name: "Canal de logs", value: cfg.logChannelId ? `<#${cfg.logChannelId}>` : "não definido", inline: true },
      { name: "Meta semanal", value: `${cfg.weeklyGoalPoints} pts`, inline: true },
      { name: "Renderização", value: cfg.useComponentsV2 ? "Components V2 (container)" : "Embed clássico", inline: true },
    )
    .setFooter({ text: guild.name });
}

async function renderMain(guild: Guild, cfg: DbGuild) {
  const [itemCount, panelCount] = await Promise.all([
    prisma.farmItem.count({ where: { guildId: guild.id } }),
    prisma.panel.count({ where: { guildId: guild.id } }),
  ]);

  const sections = new StringSelectMenuBuilder()
    .setCustomId("cfg:section")
    .setPlaceholder("Editar configuração geral")
    .addOptions(
      { label: "Identidade da facção", value: "identity", emoji: `${emoji("appearance")}`, description: "Nome, tag, cor, rodapé e banner" },
      { label: "Cargos", value: "roles", emoji: `${emoji("roles")}`, description: "Staff, gerência, membro e aprovado" },
      { label: "Canais", value: "channels", emoji: `${emoji("folder")}`, description: "Categoria de tickets, logs, ranking" },
      { label: "Meta semanal", value: "goal", emoji: `${emoji("target")}`, description: "Pontos necessários por semana" },
      { label: "Itens de farm", value: "items", emoji: `${emoji("product")}`, description: "Adicionar item e pontuação" },
      { label: "Components V2", value: "v2", emoji: `${emoji("templates")}`, description: "Alternar renderização em container" },
    );

  const panelMenu = new StringSelectMenuBuilder()
    .setCustomId("cfg:panel")
    .setPlaceholder("Editar um painel")
    .addOptions(
      PANEL_TYPES.map((type) => ({
        label: PANEL_LABELS[type],
        value: type.toLowerCase(),
        emoji: EMOJI_BY_TYPE[type],
      })),
    );

  return {
    embeds: [mainEmbed(guild, cfg, { items: itemCount, panels: panelCount })],
    components: [
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(sections),
      new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(panelMenu),
    ],
  };
}

export async function executeConfigurar(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) {
    return interaction.reply({ content: "Use este comando dentro de um servidor.", ephemeral: true });
  }
  await interaction.deferReply({ ephemeral: true });

  const cfg = await ensureGuild(interaction.guild);
  if (!canConfigure(interaction.member as GuildMember, cfg)) {
    return interaction.editReply({ content: `${emoji("forbidden")} Apenas administradores ou cargos de gerência podem configurar a facção.` });
  }

  return interaction.editReply(await renderMain(interaction.guild, cfg));
}

export async function handleSectionSelect(interaction: StringSelectMenuInteraction) {
  if (!interaction.guild) return;
  const value = interaction.values[0];
  const cfg = await ensureGuild(interaction.guild);

  switch (value) {
    case "identity": {
      const modal = new ModalBuilder().setCustomId("cfgm:identity").setTitle("Identidade da facção");
      modal.addComponents(
        textInput("factionName", "Nome da facção", cfg.factionName, true),
        textInput("factionTag", "Tag (ex: FAC)", cfg.factionTag ?? "", false),
        textInput("accentColor", "Cor de destaque (#RRGGBB)", cfg.accentColor, true),
        textInput("footerText", "Texto do rodapé", cfg.footerText, false),
        textInput("bannerUrl", "URL do banner (opcional)", cfg.bannerUrl ?? "", false),
      );
      return interaction.showModal(modal);
    }
    case "roles": {
      const modal = new ModalBuilder().setCustomId("cfgm:roles").setTitle("Cargos");
      modal.addComponents(
        textInput("staffRoleId", "ID do cargo staff", cfg.staffRoleId ?? "", false),
        textInput("managerRoleId", "ID do cargo gerência", cfg.managerRoleId ?? "", false),
        textInput("memberRoleId", "ID do cargo membro", cfg.memberRoleId ?? "", false),
        textInput("approvedRoleId", "ID do cargo aprovado", cfg.approvedRoleId ?? "", false),
      );
      return interaction.showModal(modal);
    }
    case "channels": {
      const modal = new ModalBuilder().setCustomId("cfgm:channels").setTitle("Canais e categorias");
      modal.addComponents(
        textInput("ticketCategoryId", "ID da categoria de tickets", cfg.ticketCategoryId ?? "", false),
        textInput("logChannelId", "ID do canal de logs", cfg.logChannelId ?? "", false),
        textInput("setReviewChannelId", "ID do canal de fichas", cfg.setReviewChannelId ?? "", false),
        textInput("rankingChannelId", "ID do canal de ranking", cfg.rankingChannelId ?? "", false),
        textInput("farmLogChannelId", "ID do canal de log de farm", cfg.farmLogChannelId ?? "", false),
      );
      return interaction.showModal(modal);
    }
    case "goal": {
      const modal = new ModalBuilder().setCustomId("cfgm:goal").setTitle("Meta semanal");
      modal.addComponents(textInput("weeklyGoalPoints", "Pontos por semana", String(cfg.weeklyGoalPoints), true));
      return interaction.showModal(modal);
    }
    case "items": {
      const items = await prisma.farmItem.findMany({ where: { guildId: interaction.guild.id }, orderBy: { name: "asc" } });
      const list = items.length
        ? items.map((i) => `• ${i.emoji ?? "▫️"} **${i.name}** — ${i.pointsPerUnit} pt/${i.unit}`).join("\n")
        : "_Nenhum item cadastrado ainda._";

      const modal = new ModalBuilder().setCustomId("cfgm:item").setTitle("Novo item de farm");
      modal.addComponents(
        textInput("name", "Nome do item", "", true),
        textInput("unit", "Unidade (un, kg, sacas)", "un", true),
        textInput("points", "Pontos por unidade", "1", true),
        textInput("emoji", "Emoji (opcional)", "", false),
      );
      await interaction.followUp({ content: `**Itens atuais**\n${list.slice(0, 1900)}`, ephemeral: true }).catch(() => null);
      return interaction.showModal(modal);
    }
    case "v2": {
      await prisma.guild.update({ where: { id: interaction.guild.id }, data: { useComponentsV2: !cfg.useComponentsV2 } });
      const updated = await ensureGuild(interaction.guild);
      return interaction.update(await renderMain(interaction.guild, updated));
    }
    default:
      return;
  }
}

export async function handlePanelSelect(interaction: StringSelectMenuInteraction) {
  if (!interaction.guild) return;
  const type = TYPE_BY_KEY[interaction.values[0] ?? ""];
  if (!type) return;

  const cfg = await ensureGuild(interaction.guild);
  const { record, config } = await getPanel(interaction.guild.id, type);

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${emoji("templates")} Painel: ${PANEL_LABELS[type]}`)
    .setDescription(`Facção: **${cfg.factionName}**\nEdite cada parte nos botões abaixo e publique quando estiver pronto.`)
    .addFields(
      { name: "Título", value: config.embed.title.slice(0, 100) || "—" },
      { name: "Botão", value: `${config.button.emoji || ""} ${config.button.label} (${config.button.style})`, inline: true },
      { name: "Cor", value: `\`${config.embed.colorHex}\``, inline: true },
      { name: "Canal", value: record?.channelId ? `<#${record.channelId}>` : "não definido", inline: true },
      { name: "Padrão de canal", value: `\`${config.channelPattern}\``, inline: true },
      { name: "Mensagens", value: `${Object.keys(config.messages).length} textos`, inline: true },
      { name: "Publicado", value: record?.messageId ? "sim" : "não", inline: true },
    );

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`cfg:embed:${type}`).setLabel("Embed").setEmoji(`${emoji("appearance")}`).setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`cfg:button:${type}`).setLabel("Botão").setEmoji(`${emoji("button")}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`cfg:msg:${type}:0`).setLabel("Mensagens").setEmoji(`${emoji("msg")}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`cfg:channel:${type}`).setLabel("Canal").setEmoji(`${emoji("folder")}`).setStyle(ButtonStyle.Secondary),
  );

  if (messageKeys(type).length > 5) {
    row1.addComponents(
      new ButtonBuilder().setCustomId(`cfg:msg:${type}:1`).setLabel("Textos 2").setEmoji(`${emoji("msg")}`).setStyle(ButtonStyle.Secondary),
    );
  }

  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`cfg:publish:${type}`).setLabel("Publicar no Canal").setEmoji(`${emoji("rocket")}`).setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`cfg:preview:${type}`).setLabel("Prévia").setEmoji(`${emoji("eye")}`).setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`cfg:reset:${type}`).setLabel("Padrão").setEmoji(`${emoji("reset")}`).setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId("cfg:back").setLabel("Voltar").setEmoji(`${emoji("back")}`).setStyle(ButtonStyle.Secondary),
  );

  return interaction.update({ embeds: [embed], components: [row1, row2] });
}

export async function handlePanelButton(
  interaction: ButtonInteraction,
  action: string,
  rawType: string | undefined,
) {
  if (!interaction.guild) return;
  const upper = rawType?.toUpperCase();
  const type = isPanelType(upper) ? upper : null;

  if (action === "back") {
    const cfg = await ensureGuild(interaction.guild);
    return interaction.update(await renderMain(interaction.guild, cfg));
  }
  if (!type) return;

  const { config } = await getPanel(interaction.guild.id, type);

  switch (action) {
    case "embed": {
      const modal = new ModalBuilder().setCustomId(`cfgm:embed:${type}`).setTitle(`Embed — ${PANEL_LABELS[type]}`);
      modal.addComponents(
        textInput("title", "Título", config.embed.title, true),
        new ActionRowBuilder<TextInputBuilder>().addComponents(
          new TextInputBuilder()
            .setCustomId("description")
            .setLabel("Descrição")
            .setStyle(TextInputStyle.Paragraph)
            .setValue(config.embed.description.slice(0, 1000))
            .setRequired(true)
            .setMaxLength(1000),
        ),
        textInput("colorHex", "Cor (#RRGGBB)", config.embed.colorHex, false),
        textInput("bannerUrl", "Banner (URL)", config.embed.bannerUrl, false),
        textInput("thumbnailUrl", "Thumbnail (URL)", config.embed.thumbnailUrl, false),
      );
      return interaction.showModal(modal);
    }
    case "button": {
      const modal = new ModalBuilder().setCustomId(`cfgm:button:${type}`).setTitle(`Botão — ${PANEL_LABELS[type]}`);
      modal.addComponents(
        textInput("label", "Texto do botão", config.button.label, true),
        textInput("emoji", "Emoji (unicode ou <:nome:id>)", config.button.emoji, false),
        textInput("style", "Estilo (Primary|Secondary|Success|Danger)", config.button.style, true),
        textInput("channelPattern", "Padrão de nome de canal", config.channelPattern, false),
      );
      return interaction.showModal(modal);
    }
    case "msg": {
      const page = Number.parseInt(interaction.customId.split(":")[3] ?? "0", 10);
      return openMessageModal(interaction, type, Number.isFinite(page) ? page : 0);
    }
    case "channel": {
      const modal = new ModalBuilder().setCustomId(`cfgm:channel:${type}`).setTitle(`Canal — ${PANEL_LABELS[type]}`);
      modal.addComponents(textInput("channelId", "ID do canal onde publicar", "", true));
      return interaction.showModal(modal);
    }
    case "publish": {
      await interaction.deferReply({ ephemeral: true });
      const result = await publishPanel(interaction.client, interaction.guild, type);
      return interaction.editReply(
        result.ok
          ? `${emoji("rocket")} Painel **${PANEL_LABELS[type]}** publicado com sucesso.`
          : `${emoji("warning")} Não foi possível publicar: ${result.error}`,
      );
    }
    case "preview": {
      const cfg = await ensureGuild(interaction.guild);
      const ctx = guildContext(interaction.guild, cfg, memberContext(interaction.member as GuildMember));
      const embed = buildEmbed(config, ctx, { name: interaction.guild.name, iconUrl: interaction.guild.iconURL() });
      return interaction.reply({ content: "Prévia do painel:", embeds: [embed], ephemeral: true });
    }
    case "reset": {
      await savePanelConfig(interaction.guild.id, type, defaultPanelConfig(type));
      await interaction.reply({ content: `${emoji("reset")} Painel **${PANEL_LABELS[type]}** restaurado ao padrão.`, ephemeral: true });
      return;
    }
    default:
      return;
  }
}

export async function openMessageModal(
  interaction: ButtonInteraction,
  type: PanelType,
  requestedPage: number,
) {
  const { config } = await getPanel(interaction.guildId ?? "", type);
  const keys = messageKeys(type);
  const perPage = 5;
  const pages = Math.max(1, Math.ceil(keys.length / perPage));
  const page = Math.max(0, Math.min(pages - 1, requestedPage));
  const slice = keys.slice(page * perPage, page * perPage + perPage);

  const modal = new ModalBuilder()
    .setCustomId(`cfgm:msg:${type}:${page}`)
    .setTitle(`Textos ${page + 1}/${pages} — ${PANEL_LABELS[type]}`);

  for (let i = 0; i < slice.length; i += 1) {
    const key = slice[i] as string;
    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(
        new TextInputBuilder()
          .setCustomId(`m${i}`)
          .setLabel(key.slice(0, 45))
          .setStyle(TextInputStyle.Paragraph)
          .setValue((config.messages[key] ?? "").slice(0, 1000))
          .setRequired(false)
          .setMaxLength(1000),
      ),
    );
  }

  return interaction.showModal(modal);
}

const MODAL_FIELDS = new Set(["m0", "m1", "m2", "m3", "m4"]);

export async function handleConfigModal(interaction: ModalSubmitInteraction) {
  if (!interaction.guild) return;
  const parts = interaction.customId.split(":");
  const kind = parts[1] ?? "";
  await interaction.deferReply({ ephemeral: true });

  const value = (id: string) => interaction.fields.getTextInputValue(id)?.trim() ?? "";

  switch (kind) {
    case "identity": {
      await prisma.guild.update({
        where: { id: interaction.guild.id },
        data: {
          factionName: value("factionName") || "Minha Facção",
          factionTag: value("factionTag") || null,
          accentColor: value("accentColor") || "#FF8A1F",
          footerText: value("footerText") || "{faccao_nome} • {guild_name}",
          bannerUrl: value("bannerUrl") || null,
        },
      });
      break;
    }
    case "roles": {
      await prisma.guild.update({
        where: { id: interaction.guild.id },
        data: {
          staffRoleId: value("staffRoleId") || null,
          managerRoleId: value("managerRoleId") || null,
          memberRoleId: value("memberRoleId") || null,
          approvedRoleId: value("approvedRoleId") || null,
        },
      });
      break;
    }
    case "channels": {
      await prisma.guild.update({
        where: { id: interaction.guild.id },
        data: {
          ticketCategoryId: value("ticketCategoryId") || null,
          logChannelId: value("logChannelId") || null,
          setReviewChannelId: value("setReviewChannelId") || null,
          rankingChannelId: value("rankingChannelId") || null,
          farmLogChannelId: value("farmLogChannelId") || null,
        },
      });
      break;
    }
    case "goal": {
      const goal = Number.parseInt(value("weeklyGoalPoints").replace(/[^\d]/g, ""), 10);
      await prisma.guild.update({
        where: { id: interaction.guild.id },
        data: { weeklyGoalPoints: Number.isFinite(goal) ? goal : 0 },
      });
      break;
    }
    case "item": {
      const points = Number.parseInt(value("points").replace(/[^\d]/g, ""), 10);
      await prisma.farmItem.create({
        data: {
          guildId: interaction.guild.id,
          name: value("name") || "Item",
          unit: value("unit") || "un",
          pointsPerUnit: Number.isFinite(points) && points > 0 ? points : 1,
          emoji: value("emoji") || null,
        },
      });
      break;
    }
    case "embed": {
      const type = parts[2]?.toUpperCase();
      if (!isPanelType(type)) break;
      const { config } = await getPanel(interaction.guild.id, type);
      const next: PanelConfig = {
        ...config,
        embed: {
          ...config.embed,
          title: value("title"),
          description: value("description"),
          colorHex: value("colorHex") || config.embed.colorHex,
          bannerUrl: value("bannerUrl"),
          thumbnailUrl: value("thumbnailUrl"),
          footerText: value("footerText") || config.embed.footerText,
        },
      };
      await savePanelConfig(interaction.guild.id, type, next);
      break;
    }
    case "button": {
      const type = parts[2]?.toUpperCase();
      if (!isPanelType(type)) break;
      const { config } = await getPanel(interaction.guild.id, type);
      const style = value("style");
      const valid = ["Primary", "Secondary", "Success", "Danger"].includes(style);
      const next: PanelConfig = {
        ...config,
        button: {
          label: value("label") || config.button.label,
          emoji: value("emoji"),
          style: valid ? (style as PanelConfig["button"]["style"]) : config.button.style,
        },
        channelPattern: value("channelPattern") || config.channelPattern,
      };
      await savePanelConfig(interaction.guild.id, type, next);
      break;
    }
    case "msg": {
      const type = parts[2]?.toUpperCase();
      if (!isPanelType(type)) break;
      const page = Number.parseInt(parts[3] ?? "0", 10);
      const { config } = await getPanel(interaction.guild.id, type);
      const keys = messageKeys(type);
      const slice = keys.slice(page * 5, page * 5 + 5);
      const messages = { ...config.messages };
      slice.forEach((key, index) => {
        if (!MODAL_FIELDS.has(`m${index}`)) return;
        messages[key] = value(`m${index}`);
      });
      await savePanelConfig(interaction.guild.id, type, { ...config, messages });
      break;
    }
    case "channel": {
      const type = parts[2]?.toUpperCase();
      if (!isPanelType(type)) break;
      const channelId = value("channelId").replace(/[^\d]/g, "");
      await prisma.panel.upsert({
        where: { guildId_type: { guildId: interaction.guild.id, type } },
        create: { guildId: interaction.guild.id, type, channelId, config: "{}" },
        update: { channelId },
      });
      break;
    }
    default:
      break;
  }

  const cfg = await ensureGuild(interaction.guild);
  return interaction.editReply({ content: `${emoji("confirm")} Configuração salva.`, ...(await renderMain(interaction.guild, cfg)) });
}
