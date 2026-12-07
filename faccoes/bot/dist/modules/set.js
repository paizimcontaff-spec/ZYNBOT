"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.openSetModal = openSetModal;
exports.handleSetModal = handleSetModal;
exports.handleSetDecision = handleSetDecision;
const discord_js_1 = require("discord.js");
const guild_1 = require("../lib/guild");
const panelTemplate_1 = require("../lib/panelTemplate");
const parseVariables_1 = require("../lib/parseVariables");
const format_1 = require("../lib/format");
const prisma_1 = require("../lib/prisma");
const logging_1 = require("../lib/logging");
async function openSetModal(interaction) {
    if (!interaction.guild)
        return;
    const { config } = await (0, panelTemplate_1.getPanel)(interaction.guild.id, "SET");
    const modal = new discord_js_1.ModalBuilder().setCustomId("set:modal").setTitle(config.messages.modalTitle ?? "Ficha de Recrutamento");
    modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder().setCustomId("rp_name").setLabel("Nome RP").setStyle(discord_js_1.TextInputStyle.Short).setRequired(true).setMaxLength(60)), new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder().setCustomId("rp_id").setLabel("ID na Cidade").setStyle(discord_js_1.TextInputStyle.Short).setRequired(true).setMaxLength(12)), new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder().setCustomId("phone").setLabel("Telefone").setStyle(discord_js_1.TextInputStyle.Short).setRequired(false).setMaxLength(20)), new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder().setCustomId("recruiter").setLabel("Quem Recrutou").setStyle(discord_js_1.TextInputStyle.Short).setRequired(true).setMaxLength(80)));
    await interaction.showModal(modal);
}
async function handleSetModal(interaction) {
    if (!interaction.guild)
        return;
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const cfg = await (0, guild_1.ensureGuild)(guild);
    const { config } = await (0, panelTemplate_1.getPanel)(guild.id, "SET");
    const rpName = interaction.fields.getTextInputValue("rp_name").trim();
    const rpId = interaction.fields.getTextInputValue("rp_id").trim();
    const phone = interaction.fields.getTextInputValue("phone").trim();
    const recruiter = interaction.fields.getTextInputValue("recruiter").trim();
    const ctx = (0, guild_1.guildContext)(guild, cfg, {
        ...(0, guild_1.memberContext)(interaction.member),
        rp_nome: rpName,
        rp_id: rpId,
        recrutador: recruiter,
    });
    const reviewChannelId = cfg.setReviewChannelId ?? cfg.logChannelId;
    if (!reviewChannelId) {
        return interaction.editReply({
            content: "⚠️ A gerência ainda não configurou o canal de avaliação de fichas (`/configurar`).",
        });
    }
    const channel = await guild.channels.fetch(reviewChannelId).catch(() => null);
    if (!channel || channel.type !== discord_js_1.ChannelType.GuildText) {
        return interaction.editReply({ content: "⚠️ Canal de avaliação inválido." });
    }
    const application = await prisma_1.prisma.setApplication.create({
        data: { guildId: guild.id, userId: interaction.user.id, rpName, rpId, phone, recruiter, channelId: reviewChannelId },
    });
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0xfee75c)
        .setTitle((0, parseVariables_1.parseVariables)(config.messages.logTitle ?? "Nova ficha de recrutamento", ctx))
        .setThumbnail(interaction.user.displayAvatarURL({ size: 256 }))
        .addFields({ name: "Candidato", value: `${interaction.user} (\`${interaction.user.id}\`)` }, { name: "Nome RP", value: rpName, inline: true }, { name: "ID na Cidade", value: rpId, inline: true }, { name: "Telefone", value: phone || "não informado", inline: true }, { name: "Quem recrutou", value: recruiter, inline: true })
        .setFooter({ text: `Ficha ${application.id.slice(-6)}` })
        .setTimestamp();
    const row = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(`set:approve:${application.id}`).setLabel("Aprovar").setEmoji("✅").setStyle(discord_js_1.ButtonStyle.Success), new discord_js_1.ButtonBuilder().setCustomId(`set:reject:${application.id}`).setLabel("Recusar").setEmoji("❌").setStyle(discord_js_1.ButtonStyle.Danger));
    const sent = await channel.send({ content: `${interaction.user}`, embeds: [embed], components: [row] });
    await prisma_1.prisma.setApplication.update({ where: { id: application.id }, data: { messageId: sent.id } });
    await interaction.editReply({ content: (0, parseVariables_1.parseVariables)(config.messages.welcome ?? "", ctx) });
}
async function handleSetDecision(interaction, approve) {
    if (!interaction.guild)
        return;
    await interaction.deferReply({ ephemeral: true });
    const guild = interaction.guild;
    const id = interaction.customId.split(":")[2];
    if (!id)
        return interaction.editReply({ content: "Ficha inválida." });
    const application = await prisma_1.prisma.setApplication.findUnique({ where: { id } });
    if (!application)
        return interaction.editReply({ content: "Ficha não encontrada." });
    if (application.status !== "PENDING") {
        return interaction.editReply({ content: `Esta ficha já foi ${application.status === "APPROVED" ? "aprovada" : "recusada"}.` });
    }
    const cfg = await (0, guild_1.ensureGuild)(guild);
    const { config } = await (0, panelTemplate_1.getPanel)(guild.id, "SET");
    const member = await guild.members.fetch(application.userId).catch(() => null);
    const ctx = (0, guild_1.guildContext)(guild, cfg, {
        ...(member ? (0, guild_1.memberContext)(member) : { user_id: application.userId }),
        rp_nome: application.rpName,
        rp_id: application.rpId,
        recrutador: application.recruiter,
    });
    await prisma_1.prisma.setApplication.update({
        where: { id },
        data: {
            status: approve ? "APPROVED" : "REJECTED",
            reviewerId: interaction.user.id,
            reviewedAt: new Date(),
        },
    });
    const resultEmbed = new discord_js_1.EmbedBuilder()
        .setColor(approve ? 0x57f287 : 0xed4245)
        .setTitle(approve ? "✅ Ficha aprovada" : "❌ Ficha recusada")
        .setDescription(approve ? (0, parseVariables_1.parseVariables)(config.messages.approved ?? "", ctx) : (0, parseVariables_1.parseVariables)(config.messages.rejected ?? "", ctx))
        .addFields({ name: "Candidato", value: member ? `${member}` : `<@${application.userId}>`, inline: true }, { name: "Nome RP", value: application.rpName, inline: true }, { name: "Revisor", value: `${interaction.user}`, inline: true })
        .setTimestamp();
    if (approve && member) {
        // Apelido, cargos e canal privado de farm.
        await member
            .setNickname(`[${application.rpId}] ${application.rpName}`.slice(0, 32))
            .catch(() => null);
        const roles = [cfg.approvedRoleId, cfg.memberRoleId, cfg.staffRoleId].filter((r) => Boolean(r));
        for (const roleId of roles) {
            await member.roles.add(roleId).catch(() => null);
        }
        await prisma_1.prisma.member.upsert({
            where: { guildId_userId: { guildId: guild.id, userId: member.id } },
            create: {
                guildId: guild.id,
                userId: member.id,
                rpName: application.rpName,
                rpId: application.rpId,
                phone: application.phone,
            },
            update: { rpName: application.rpName, rpId: application.rpId, phone: application.phone },
        });
        const farmName = (0, format_1.slugifyChannelName)((0, parseVariables_1.parseVariables)(config.channelPattern || "farm-{rp_id}-{rp_nome}", ctx)) || `farm-${application.rpId}`;
        const farmChannel = await guild.channels.create({
            name: farmName,
            type: discord_js_1.ChannelType.GuildText,
            parent: cfg.ticketCategoryId ?? undefined,
            topic: `Farm de ${application.rpName} • ID ${application.rpId}`,
            permissionOverwrites: [
                { id: guild.roles.everyone.id, deny: [discord_js_1.PermissionFlagsBits.ViewChannel] },
                { id: member.id, allow: [discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages, discord_js_1.PermissionFlagsBits.ReadMessageHistory] },
                { id: interaction.client.user.id, allow: [discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages] },
                ...(cfg.managerRoleId
                    ? [{ id: cfg.managerRoleId, allow: [discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages] }]
                    : []),
            ],
        });
        await farmChannel
            .send({
            content: `${member}`,
            embeds: [
                new discord_js_1.EmbedBuilder()
                    .setColor(0x57f287)
                    .setTitle("🌾 Seu canal de farm")
                    .setDescription(`Bem-vindo(a), **${application.rpName}**!\nUse este canal para registrar entregas de farm e comprovantes.\n\n**ID:** \`${application.rpId}\``),
            ],
        })
            .catch(() => null);
        await member
            .send({
            embeds: [
                new discord_js_1.EmbedBuilder()
                    .setColor(0x57f287)
                    .setTitle(`Aprovado em ${guild.name}`)
                    .setDescription((0, parseVariables_1.parseVariables)(config.messages.approved ?? "", ctx)),
            ],
        })
            .catch(() => null);
    }
    else if (member) {
        await member
            .send({
            embeds: [
                new discord_js_1.EmbedBuilder()
                    .setColor(0xed4245)
                    .setTitle(`Recusado em ${guild.name}`)
                    .setDescription((0, parseVariables_1.parseVariables)(config.messages.rejected ?? "", ctx)),
            ],
        })
            .catch(() => null);
    }
    const components = [];
    if (interaction.message?.editable) {
        await interaction.message.edit({ embeds: [resultEmbed], components }).catch(() => null);
    }
    await (0, logging_1.sendLog)(interaction.client, cfg.logChannelId, { embeds: [resultEmbed] });
    await interaction.editReply({ content: approve ? "✅ Ficha aprovada." : "❌ Ficha recusada." });
}
//# sourceMappingURL=set.js.map