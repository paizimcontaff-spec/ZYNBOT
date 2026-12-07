import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  PermissionFlagsBits,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type GuildMember,
  type TextChannel,
} from "discord.js";
import type { ActionPlan, Guild } from "@prisma/client";
import { ensureGuild } from "../lib/guild";
import { prisma } from "../lib/prisma";
import { sendLog } from "../lib/logging";
import { hasAccess, requireAccess } from "../lib/permissions";
import { factionEmbed, fieldValue, money, parseMoneyToCents } from "../lib/ui";
import { slugifyChannelName } from "../lib/format";
import { recordCash } from "./finance";
import { emoji } from "../lib/emojis";

function participantsOf(action: ActionPlan): string[] {
  try {
    const parsed = JSON.parse(action.participants) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function buildActionEmbed(guild: { name: string }, cfg: Guild, action: ActionPlan) {
  const participants = participantsOf(action);
  const statusLabel =
    action.status === "RUNNING" ? `${emoji("dotGreen")} Em andamento` : action.status === "DONE" ? `${emoji("dotGrey")} Finalizada` : `${emoji("dotYellow")} Aberta`;

  const embed = factionEmbed(guild, cfg, {
    title: `${emoji("target")} ${action.name}`,
    color: action.status === "DONE" ? "neutral" : action.status === "RUNNING" ? "success" : "primary",
  });

  embed.addFields(
    { name: "Status", value: statusLabel, inline: true },
    { name: "Vagas", value: `${participants.length}/${action.vacancies || "∞"}`, inline: true },
    { name: "Horário", value: action.scheduledAt || "a combinar", inline: true },
    { name: "Armamento", value: action.weapon || "não informado", inline: true },
    { name: "Organizada por", value: `<@${action.createdById}>`, inline: true },
    { name: "Voz", value: action.voiceChannelId ? `<#${action.voiceChannelId}>` : "ainda não criada", inline: true },
  );

  embed.addFields({
    name: "Participantes",
    value: fieldValue(participants.map((id, index) => `${index + 1}. <@${id}>`)),
  });

  if (action.status === "DONE") {
    embed.addFields({
      name: "Resultado",
      value: `${action.result === "VITORIA" ? `${emoji("trophy")} Vitória` : action.result === "DERROTA" ? `${emoji("skull")} Derrota` : "não registrado"}${action.profitCents ? ` · lucro ${money(action.profitCents)}` : ""}`,
    });
  }

  return embed;
}

export function actionComponents(action: ActionPlan) {
  if (action.status === "DONE") return [];
  return [
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId(`action:join:${action.id}`).setLabel("Participar").setEmoji(`${emoji("confirm")}`).setStyle(ButtonStyle.Success).setDisabled(action.status !== "OPEN"),
      new ButtonBuilder().setCustomId(`action:leave:${action.id}`).setLabel("Sair").setEmoji(`${emoji("door")}`).setStyle(ButtonStyle.Secondary).setDisabled(action.status !== "OPEN"),
      new ButtonBuilder().setCustomId(`action:start:${action.id}`).setLabel("Iniciar").setEmoji(`${emoji("play")}`).setStyle(ButtonStyle.Primary).setDisabled(action.status !== "OPEN"),
      new ButtonBuilder().setCustomId(`action:finish:${action.id}`).setLabel("Finalizar").setEmoji(`${emoji("finish")}`).setStyle(ButtonStyle.Danger).setDisabled(action.status !== "RUNNING"),
    ),
  ];
}

/** /criar-acao — publica o embed com lista dinâmica e botões. */
export async function executeCreateAction(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild || !interaction.channel) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "staff", "criar ações"))) return;

  const name = interaction.options.getString("nome", true).trim();
  const vacancies = interaction.options.getInteger("vagas") ?? 0;
  const scheduledAt = interaction.options.getString("horario")?.trim() || null;
  const weapon = interaction.options.getString("armamento")?.trim() || null;

  const action = await prisma.actionPlan.create({
    data: {
      guildId: interaction.guild.id,
      name,
      vacancies,
      scheduledAt,
      weapon,
      createdById: interaction.user.id,
      channelId: interaction.channel.id,
    },
  });

  const embed = buildActionEmbed(interaction.guild, cfg, action);
  const message = await interaction.editReply({ embeds: [embed], components: actionComponents(action) });

  await prisma.actionPlan.update({ where: { id: action.id }, data: { messageId: message.id } });

  await sendLog(interaction.client, cfg.logChannelId, {
    embeds: [
      new EmbedBuilder()
        .setColor(0x5865f2)
        .setDescription(`${emoji("target")} Ação **${name}** criada por ${interaction.user} (${vacancies || "∞"} vagas).`)
        .setTimestamp(),
    ],
  });
}

export async function handleActionButton(interaction: ButtonInteraction, verb: string, actionId: string) {
  if (!interaction.guild) return;
  const cfg = await ensureGuild(interaction.guild);
  const action = await prisma.actionPlan.findUnique({ where: { id: actionId } });
  if (!action || action.guildId !== interaction.guild.id) {
    return interaction.reply({ content: "Ação não encontrada.", ephemeral: true });
  }

  if (verb === "join" || verb === "leave") {
    if (action.status !== "OPEN") {
      return interaction.reply({ content: "Esta ação não está mais aberta para inscrições.", ephemeral: true });
    }
    const participants = participantsOf(action);
    if (verb === "join") {
      if (participants.includes(interaction.user.id)) {
        return interaction.reply({ content: "Você já está na lista desta ação.", ephemeral: true });
      }
      if (action.vacancies > 0 && participants.length >= action.vacancies) {
        return interaction.reply({ content: "As vagas já foram preenchidas.", ephemeral: true });
      }
      participants.push(interaction.user.id);
    } else {
      const index = participants.indexOf(interaction.user.id);
      if (index < 0) return interaction.reply({ content: "Você não está na lista.", ephemeral: true });
      participants.splice(index, 1);
    }

    const updated = await prisma.actionPlan.update({
      where: { id: action.id },
      data: { participants: JSON.stringify(participants) },
    });

    await interaction.update({
      embeds: [buildActionEmbed(interaction.guild, cfg, updated)],
      components: actionComponents(updated),
    });

    if (verb === "join" && updated.voiceChannelId) {
      await interaction.guild.channels
        .edit(updated.voiceChannelId, {
          permissionOverwrites: voiceOverwrites(interaction.client.user!.id, interaction.guild.roles.everyone.id, participants),
        })
        .catch(() => null);
    }
    return;
  }

  if (verb === "start") {
    if (!hasAccess(interaction.member as GuildMember, cfg, "staff")) {
      return interaction.reply({ content: `${emoji("forbidden")} Apenas staff/gerência pode iniciar a ação.`, ephemeral: true });
    }
    return startAction(interaction, action, cfg);
  }

  if (verb === "finish") {
    if (!hasAccess(interaction.member as GuildMember, cfg, "staff")) {
      return interaction.reply({ content: `${emoji("forbidden")} Apenas staff/gerência pode finalizar a ação.`, ephemeral: true });
    }
    return interaction.reply({
      content: `Use \`/finalizar-acao acao:${action.id} resultado:<vitória|derrota> lucro:<valor>\` para registrar o resultado.`,
      ephemeral: true,
    });
  }
}

function voiceOverwrites(botId: string, everyoneId: string, participants: string[]) {
  return [
    { id: everyoneId, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect] },
    { id: botId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.ManageChannels] },
    ...participants.map((id) => ({
      id,
      allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect, PermissionFlagsBits.Speak],
    })),
  ];
}

async function startAction(interaction: ButtonInteraction | ChatInputCommandInteraction, action: ActionPlan, cfg: Guild) {
  if (!interaction.guild) return;
  const participants = participantsOf(action);
  if (participants.length === 0) {
    const payload = { content: "Ninguém está inscrito nesta ação ainda.", ephemeral: true as const };
    return interaction.deferred || interaction.replied ? interaction.followUp(payload) : interaction.reply(payload);
  }

  let voiceChannelId = action.voiceChannelId;
  if (!voiceChannelId) {
    const channel = await interaction.guild.channels.create({
      name: `${emoji("target")} ${slugifyChannelName(action.name) || "acao"}`,
      type: ChannelType.GuildVoice,
      parent: cfg.actionCategoryId ?? undefined,
      userLimit: participants.length + 1,
      permissionOverwrites: voiceOverwrites(interaction.client.user!.id, interaction.guild.roles.everyone.id, participants),
      reason: `Ação ${action.name} iniciada por ${interaction.user.tag}`,
    });
    voiceChannelId = channel.id;
  }

  const updated = await prisma.actionPlan.update({
    where: { id: action.id },
    data: { status: "RUNNING", voiceChannelId, startedAt: new Date() },
  });

  const radio = cfg.radioFrequency || "não configurada (`/set-radio`)";
  const embed = factionEmbed(interaction.guild, cfg, {
    title: `${emoji("play")} Ação iniciada`,
    description: `**${action.name}** começou!\n\n**Rádio:** \`${radio}\`\n**Canal de voz:** <#${voiceChannelId}>`,
    color: "success",
  });

  if (interaction.isButton()) {
    await interaction.update({ embeds: [buildActionEmbed(interaction.guild, cfg, updated)], components: actionComponents(updated) });
  } else if (interaction.deferred || interaction.replied) {
    await interaction.editReply({ embeds: [embed] });
  } else {
    await interaction.reply({ embeds: [embed] });
  }

  for (const participantId of participants) {
    const member = await interaction.guild.members.fetch(participantId).catch(() => null);
    await member
      ?.send({
        embeds: [
          factionEmbed(null, cfg, {
            title: `${emoji("target")} Ação iniciada — entre na rádio`,
            description: `Olá! A ação **${action.name}** começou.\n\n**Frequência da rádio:** \`${radio}\`\n**Canal de voz:** <#${voiceChannelId}>\n\nBoa sorte.`,
            color: "primary",
          }),
        ],
      })
      .catch(() => null);
  }

  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed] });
}

/** /iniciar-acao [acao] — alternativa por comando. */
export async function executeStartAction(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "staff", "iniciar ações"))) return;

  const id = interaction.options.getString("acao");
  const action = id
    ? await prisma.actionPlan.findUnique({ where: { id } })
    : await prisma.actionPlan.findFirst({
        where: { guildId: interaction.guild.id, status: "OPEN" },
        orderBy: { createdAt: "desc" },
      });

  if (!action || action.guildId !== interaction.guild.id) {
    return interaction.editReply({ content: "Nenhuma ação aberta encontrada. Crie com `/criar-acao`." });
  }
  if (action.status !== "OPEN") {
    return interaction.editReply({ content: "Essa ação já foi iniciada ou finalizada." });
  }

  return startAction(interaction, action, cfg);
}

/** /finalizar-acao — fecha a voz, registra resultado e soma o lucro no caixa. */
export async function executeFinishAction(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply();
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "staff", "finalizar ações"))) return;

  const id = interaction.options.getString("acao");
  const action = id
    ? await prisma.actionPlan.findUnique({ where: { id } })
    : await prisma.actionPlan.findFirst({
        where: { guildId: interaction.guild.id, status: "RUNNING" },
        orderBy: { startedAt: "desc" },
      });

  if (!action || action.guildId !== interaction.guild.id) {
    return interaction.editReply({ content: "Nenhuma ação em andamento encontrada." });
  }

  const resultRaw = interaction.options.getString("resultado", true);
  const result = resultRaw === "vitoria" ? "VITORIA" : "DERROTA";
  const profitCents = parseMoneyToCents(interaction.options.getString("lucro") ?? "0") ?? 0;

  if (action.voiceChannelId) {
    const channel = await interaction.guild.channels.fetch(action.voiceChannelId).catch(() => null);
    await channel?.delete("Ação finalizada").catch(() => null);
  }

  const updated = await prisma.actionPlan.update({
    where: { id: action.id },
    data: { status: "DONE", result, profitCents, finishedAt: new Date(), voiceChannelId: null },
  });

  if (profitCents > 0) {
    await recordCash({
      guildId: interaction.guild.id,
      kind: "IN",
      amountCents: profitCents,
      reason: `lucro da ação ${action.name}`,
      userId: interaction.user.id,
    });
  }

  const embed = factionEmbed(interaction.guild, cfg, {
    title: result === "VITORIA" ? `${emoji("trophy")} Ação finalizada — Vitória` : `${emoji("skull")} Ação finalizada — Derrota`,
    description: `**${action.name}**\nParticipantes: **${participantsOf(updated).length}**\nLucro: **${money(profitCents)}**${profitCents > 0 ? " (somado ao caixa)" : ""}`,
    color: result === "VITORIA" ? "success" : "danger",
  });

  await interaction.editReply({ embeds: [embed] });
  await sendLog(interaction.client, cfg.logChannelId, { embeds: [embed] });

  if (updated.channelId && updated.messageId) {
    const channel = await interaction.guild.channels.fetch(updated.channelId).catch(() => null);
    if (channel && channel.type === ChannelType.GuildText) {
      const message = await (channel as TextChannel).messages.fetch(updated.messageId).catch(() => null);
      await message?.edit({ embeds: [buildActionEmbed(interaction.guild, cfg, updated)], components: [] }).catch(() => null);
    }
  }
}

/** /set-radio — define a frequência usada nas ações. */
export async function executeSetRadio(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  await interaction.deferReply({ ephemeral: true });
  const cfg = await ensureGuild(interaction.guild);
  if (!(await requireAccess(interaction, cfg, "manager", "definir a rádio"))) return;

  const frequency = interaction.options.getString("frequencia", true).trim().slice(0, 40);
  await prisma.guild.update({ where: { id: interaction.guild.id }, data: { radioFrequency: frequency } });

  return interaction.editReply({
    embeds: [factionEmbed(interaction.guild, cfg, { title: `${emoji("radio")} Rádio atualizada`, description: `Frequência padrão: \`${frequency}\``, color: "success" })],
  });
}

/** /radio — só membros da facção veem (resposta ephemeral). */
export async function executeRadio(interaction: ChatInputCommandInteraction) {
  if (!interaction.guild) return;
  const cfg = await ensureGuild(interaction.guild);
  if (!hasAccess(interaction.member as GuildMember, cfg, "member")) {
    return interaction.reply({ content: `${emoji("forbidden")} Apenas membros da facção podem ver a frequência.`, ephemeral: true });
  }
  return interaction.reply({
    embeds: [
      factionEmbed(interaction.guild, cfg, {
        title: `${emoji("radio")} Rádio da facção`,
        description: cfg.radioFrequency ? `Frequência atual: \`${cfg.radioFrequency}\`` : "Nenhuma frequência definida. A gerência pode usar `/set-radio`.",
        color: "info",
      }),
    ],
    ephemeral: true,
  });
}
