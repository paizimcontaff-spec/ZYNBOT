"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.commands = exports.painel = exports.ranking = exports.configurar = void 0;
const discord_js_1 = require("discord.js");
const configurar_1 = require("../modules/configurar");
const farm_1 = require("../modules/farm");
const guild_1 = require("../lib/guild");
exports.configurar = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("configurar")
        .setDescription("Abre o painel administrativo white-label da facção")
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageGuild)
        .setDMPermission(false),
    execute: async (interaction) => (0, configurar_1.executeConfigurar)(interaction),
};
exports.ranking = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("ranking")
        .setDescription("Mostra o ranking de farm da semana e o progresso da meta")
        .setDMPermission(false),
    execute: async (interaction) => {
        if (!interaction.guild) {
            return interaction.reply({ content: "Use dentro de um servidor.", ephemeral: true });
        }
        await interaction.deferReply();
        const cfg = await (0, guild_1.ensureGuild)(interaction.guild);
        const embed = await (0, farm_1.buildRanking)(interaction.guild.id, cfg.factionName, cfg.weeklyGoalPoints);
        return interaction.editReply({ embeds: [embed] });
    },
};
exports.painel = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("painel")
        .setDescription("Atalho para publicar um painel no canal atual")
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageGuild)
        .setDMPermission(false)
        .addStringOption((option) => option
        .setName("tipo")
        .setDescription("Qual painel publicar")
        .setRequired(true)
        .addChoices({ name: "Tickets", value: "TICKETS" }, { name: "Pedir Set", value: "SET" }, { name: "Farm", value: "FARM" }, { name: "Bate-Ponto", value: "PONTO" }, { name: "Encomendas", value: "ENCOMENDAS" })),
    execute: async (interaction) => {
        if (!interaction.guild || !interaction.channel) {
            return interaction.reply({ content: "Use dentro de um canal de servidor.", ephemeral: true });
        }
        const raw = interaction.options.getString("tipo", true);
        const type = raw;
        await interaction.deferReply({ ephemeral: true });
        const { publishPanel } = await Promise.resolve().then(() => __importStar(require("../lib/publishPanel")));
        const result = await publishPanel(interaction.client, interaction.guild, type, interaction.channel.id);
        return interaction.editReply(result.ok
            ? { embeds: [new discord_js_1.EmbedBuilder().setColor(0x57f287).setDescription("🚀 Painel publicado neste canal.")] }
            : { embeds: [new discord_js_1.EmbedBuilder().setColor(0xed4245).setDescription(`⚠️ ${result.error}`)] });
    },
};
exports.commands = [exports.configurar, exports.ranking, exports.painel];
//# sourceMappingURL=index.js.map