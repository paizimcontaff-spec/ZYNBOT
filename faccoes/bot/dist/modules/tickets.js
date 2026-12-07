"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openTicket = openTicket;
exports.claimTicket = claimTicket;
exports.openAddMemberModal = openAddMemberModal;
exports.handleAddMemberModal = handleAddMemberModal;
exports.openNotifyModal = openNotifyModal;
exports.handleNotifyModal = handleNotifyModal;
exports.closeTicket = closeTicket;
exports.deleteTicketChannel = deleteTicketChannel;
const discord_js_1 = require("discord.js");
const guild_1 = require("../lib/guild");
const panelTemplate_1 = require("../lib/panelTemplate");
const parseVariables_1 = require("../lib/parseVariables");
const format_1 = require("../lib/format");
const prisma_1 = require("../lib/prisma");
const logging_1 = require("../lib/logging");
const transcript_1 = require("../lib/transcript");
const discord_js_2 = require("discord.js");
function ticketButtons() {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId("ticket:claim").setLabel("Assumir Ticket").setEmoji("🙋").setStyle(discord_js_1.ButtonStyle.Primary), new discord_js_1.ButtonBuilder().setCustomId("ticket:add").setLabel("Adicionar Membro").setEmoji("➕").setStyle(discord_js_1.ButtonStyle.Secondary), new discord_js_1.ButtonBuilder().setCustomId("ticket:notify").setLabel("Notificar DM").setEmoji("📨").setStyle(discord_js_1.ButtonStyle.Secondary), new discord_js_1.ButtonBuilder().setCustomId("ticket:close").setLabel("Fechar Ticket").setEmoji("🔒").setStyle(discord_js_1.ButtonStyle.Danger));
}
const ticketChannelPermissions = [
    discord_js_1.PermissionFlagsBits.ViewChannel,
    discord_js_1.PermissionFlagsBits.SendMessages,
    discord_js_1.PermissionFlagsBits.ReadMessageHistory,
    discord_js_1.PermissionFlagsBits.AttachFiles,
    discord_js_1.PermissionFlagsBits.EmbedLinks,
];
/** Abre um ticket na categoria escolhida no select do painel. */
async function openTicket(interaction, categoryValue) {
    if (!interaction.guild)
        return;
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const cfg = await (0, guild_1.ensureGuild)(guild);
    const { config } = await (0, panelTemplate_1.getPanel)(guild.id, "TICKETS");
    const category = config.categories.find((c) => c.value === categoryValue) ?? config.categories[0] ?? { label: "Suporte", emoji: "🛠️", value: "suporte" };
    const ticketProtocol = (0, format_1.protocol)();
    const ctx = (0, guild_1.guildContext)(guild, cfg, {
        ...(0, guild_1.memberContext)(interaction.member),
        categoria: category.label,
        protocolo: ticketProtocol,
    });
    const channelName = (0, format_1.slugifyChannelName)((0, parseVariables_1.parseVariables)(config.channelPattern, ctx)) || `ticket-${ticketProtocol.toLowerCase()}`;
    const overwrites = [
        { id: guild.roles.everyone.id, deny: [discord_js_1.PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: ticketChannelPermissions },
    ];
    if (interaction.client.user) {
        overwrites.push({ id: interaction.client.user.id, allow: ticketChannelPermissions });
    }
    if (cfg.staffRoleId)
        overwrites.push({ id: cfg.staffRoleId, allow: ticketChannelPermissions });
    if (cfg.managerRoleId)
        overwrites.push({ id: cfg.managerRoleId, allow: ticketChannelPermissions });
    const channel = await guild.channels.create({
        name: channelName,
        type: discord_js_1.ChannelType.GuildText,
        parent: cfg.ticketCategoryId ?? undefined,
        topic: `Ticket ${ticketProtocol} • ${category.label} • aberto por ${interaction.user.tag}`,
        permissionOverwrites: overwrites,
    });
    await prisma_1.prisma.ticket.create({
        data: {
            guildId: guild.id,
            protocol: ticketProtocol,
            category: category.label,
            channelId: channel.id,
            userId: interaction.user.id,
            subject: category.label,
        },
    });
    const welcome = new discord_js_2.EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle(`Ticket ${ticketProtocol} • ${category.label}`)
        .setDescription((0, parseVariables_1.parseVariables)(config.messages.welcome ?? "", ctx))
        .setTimestamp();
    await channel.send({ content: `${interaction.user}`, embeds: [welcome], components: [ticketButtons()] });
    await interaction.editReply({ content: `✅ Ticket aberto em ${channel}.` });
}
async function claimTicket(interaction) {
    if (!interaction.guild || !interaction.channel)
        return;
    const ticket = await prisma_1.prisma.ticket.findUnique({ where: { channelId: interaction.channel.id } });
    if (!ticket)
        return interaction.reply({ content: "Este canal não é um ticket.", ephemeral: true });
    if (ticket.claimedById) {
        return interaction.reply({ content: `Este ticket já foi assumido por <@${ticket.claimedById}>.`, ephemeral: true });
    }
    const cfg = await (0, guild_1.ensureGuild)(interaction.guild);
    const { config } = await (0, panelTemplate_1.getPanel)(interaction.guild.id, "TICKETS");
    const ctx = (0, guild_1.guildContext)(interaction.guild, cfg, {
        ...(0, guild_1.memberContext)(interaction.member),
        categoria: ticket.category,
        protocolo: ticket.protocol,
    });
    await prisma_1.prisma.ticket.update({ where: { id: ticket.id }, data: { claimedById: interaction.user.id } });
    await interaction.reply({ content: (0, parseVariables_1.parseVariables)(config.messages.claimed ?? "", ctx) });
}
async function openAddMemberModal(interaction) {
    const modal = new discord_js_1.ModalBuilder().setCustomId("ticket:add:modal").setTitle("Adicionar membro ao ticket");
    modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder()
        .setCustomId("member")
        .setLabel("ID ou @menção do membro")
        .setStyle(discord_js_1.TextInputStyle.Short)
        .setRequired(true)
        .setMaxLength(64)));
    await interaction.showModal(modal);
}
async function handleAddMemberModal(interaction) {
    if (!interaction.guild || !interaction.channel || !("permissionOverwrites" in interaction.channel))
        return;
    const raw = interaction.fields.getTextInputValue("member").trim();
    const memberId = raw.replace(/[<@!>]/g, "");
    const member = await interaction.guild.members.fetch(memberId).catch(() => null);
    if (!member)
        return interaction.reply({ content: "Membro não encontrado nesse servidor.", ephemeral: true });
    const channel = interaction.channel;
    await channel.permissionOverwrites.edit(member.id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
    });
    const cfg = await (0, guild_1.ensureGuild)(interaction.guild);
    const { config } = await (0, panelTemplate_1.getPanel)(interaction.guild.id, "TICKETS");
    const ctx = (0, guild_1.guildContext)(interaction.guild, cfg, { ...(0, guild_1.memberContext)(member) });
    await interaction.reply({ content: (0, parseVariables_1.parseVariables)(config.messages.addedMember ?? "", ctx) });
}
async function openNotifyModal(interaction) {
    const modal = new discord_js_1.ModalBuilder().setCustomId("ticket:notify:modal").setTitle("Notificar por DM");
    modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder()
        .setCustomId("message")
        .setLabel("Mensagem para o solicitante")
        .setStyle(discord_js_1.TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(1500)));
    await interaction.showModal(modal);
}
async function handleNotifyModal(interaction) {
    if (!interaction.guild || !interaction.channel)
        return;
    const ticket = await prisma_1.prisma.ticket.findUnique({ where: { channelId: interaction.channel.id } });
    if (!ticket)
        return interaction.reply({ content: "Este canal não é um ticket.", ephemeral: true });
    const message = interaction.fields.getTextInputValue("message");
    const user = await interaction.client.users.fetch(ticket.userId).catch(() => null);
    if (!user)
        return interaction.reply({ content: "Solicitante não encontrado.", ephemeral: true });
    const ok = await user
        .send({
        embeds: [
            new discord_js_2.EmbedBuilder()
                .setColor(0x5865f2)
                .setTitle(`Mensagem sobre o ticket ${ticket.protocol}`)
                .setDescription(message)
                .setFooter({ text: interaction.guild.name })
                .setTimestamp(),
        ],
    })
        .then(() => true)
        .catch(() => false);
    const cfg = await (0, guild_1.ensureGuild)(interaction.guild);
    const { config } = await (0, panelTemplate_1.getPanel)(interaction.guild.id, "TICKETS");
    const ctx = (0, guild_1.guildContext)(interaction.guild, cfg, { protocolo: ticket.protocol });
    await interaction.reply({
        content: ok ? (0, parseVariables_1.parseVariables)(config.messages.notified ?? "", ctx) : "⚠️ Não foi possível enviar a DM (usuário pode estar com DMs fechadas).",
        ephemeral: true,
    });
}
async function closeTicket(interaction) {
    if (!interaction.guild || !interaction.channel)
        return;
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const channel = interaction.channel;
    const ticket = await prisma_1.prisma.ticket.findUnique({ where: { channelId: channel.id } });
    const cfg = await (0, guild_1.ensureGuild)(guild);
    const { config } = await (0, panelTemplate_1.getPanel)(guild.id, "TICKETS");
    const ctx = (0, guild_1.guildContext)(guild, cfg, {
        ...(0, guild_1.memberContext)(interaction.member),
        categoria: ticket?.category ?? "Atendimento",
        protocolo: ticket?.protocol ?? channel.name,
    });
    const transcript = await (0, transcript_1.createTranscript)(channel, { guildName: guild.name, protocol: ticket?.protocol ?? channel.name });
    if (ticket) {
        await prisma_1.prisma.ticket.update({
            where: { id: ticket.id },
            data: {
                status: "CLOSED",
                closedAt: new Date(),
                transcriptUrl: transcript.savedPath,
            },
        });
    }
    const logEmbed = new discord_js_2.EmbedBuilder()
        .setColor(0xed4245)
        .setTitle((0, parseVariables_1.parseVariables)(config.messages.logTitle ?? "Ticket encerrado", ctx))
        .addFields({ name: "Protocolo", value: `\`${ticket?.protocol ?? "—"}\``, inline: true }, { name: "Categoria", value: ticket?.category ?? "—", inline: true }, { name: "Aberto por", value: ticket ? `<@${ticket.userId}>` : "—", inline: true }, { name: "Fechado por", value: `${interaction.user}`, inline: true }, { name: "Assumido por", value: ticket?.claimedById ? `<@${ticket.claimedById}>` : "ninguém", inline: true })
        .setTimestamp();
    await (0, logging_1.sendLog)(interaction.client, cfg.logChannelId, { embeds: [logEmbed], files: [transcript.attachment] });
    await interaction.editReply({ content: (0, parseVariables_1.parseVariables)(config.messages.closed ?? "", ctx) });
    if (cfg.ticketArchiveCategoryId) {
        await channel.setParent(cfg.ticketArchiveCategoryId, { lockPermissions: false }).catch(() => null);
        await channel.permissionOverwrites.edit(guild.roles.everyone.id, { ViewChannel: false }).catch(() => null);
        await channel
            .send({
            embeds: [new discord_js_2.EmbedBuilder().setColor(0xed4245).setDescription("🔒 Ticket encerrado. Canal arquivado.")],
            components: [
                new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId("ticket:delete").setLabel("Excluir Canal").setEmoji("🗑️").setStyle(discord_js_1.ButtonStyle.Danger)),
            ],
        })
            .catch(() => null);
        return;
    }
    await channel.delete(`Ticket ${ticket?.protocol ?? ""} encerrado por ${interaction.user.tag}`).catch(() => null);
}
async function deleteTicketChannel(interaction) {
    if (!interaction.channel || interaction.channel.type !== discord_js_1.ChannelType.GuildText)
        return;
    await interaction.reply({ content: "Canal será excluído em 3 segundos…", ephemeral: true });
    setTimeout(() => {
        interaction.channel?.delete("Ticket excluído pela staff").catch(() => null);
    }, 3000);
}
//# sourceMappingURL=tickets.js.map