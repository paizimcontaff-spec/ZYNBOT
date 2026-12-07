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
exports.onInteraction = onInteraction;
exports.shutdown = shutdown;
const discord_js_1 = require("discord.js");
const commands_1 = require("../commands");
const prisma_1 = require("../lib/prisma");
const panelTemplate_1 = require("../lib/panelTemplate");
const tickets_1 = require("../modules/tickets");
const set_1 = require("../modules/set");
const farm_1 = require("../modules/farm");
const ponto_1 = require("../modules/ponto");
const encomendas_1 = require("../modules/encomendas");
const configurar_1 = require("../modules/configurar");
function parseId(interaction, index) {
    return interaction.customId.split(":")[index];
}
async function handleButton(interaction) {
    const [scope, action] = interaction.customId.split(":");
    if (!scope)
        return;
    switch (scope) {
        case "panel":
            switch (action) {
                case "tickets": {
                    if (!interaction.guild)
                        return;
                    const { config } = await (0, panelTemplate_1.getPanel)(interaction.guild.id, "TICKETS");
                    if (config.categories.length > 1) {
                        return interaction.reply({
                            content: "Qual o motivo do seu atendimento?",
                            components: [
                                new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.StringSelectMenuBuilder()
                                    .setCustomId("ticket:cat")
                                    .setPlaceholder("Escolha a categoria")
                                    .addOptions(config.categories.slice(0, 25).map((c) => ({
                                    label: c.label.slice(0, 100),
                                    value: c.value.slice(0, 100),
                                    emoji: c.emoji || undefined,
                                })))),
                            ],
                            ephemeral: true,
                        });
                    }
                    return (0, tickets_1.openTicket)(interaction, config.categories[0]?.value);
                }
                case "set":
                    return (0, set_1.openSetModal)(interaction);
                case "farm":
                    return (0, farm_1.openFarmDeliver)(interaction);
                case "ponto":
                    return (0, ponto_1.togglePonto)(interaction);
                case "encomendas":
                    return (0, encomendas_1.openOrderMode)(interaction);
                default:
                    return;
            }
        case "ticket":
            switch (action) {
                case "claim":
                    return (0, tickets_1.claimTicket)(interaction);
                case "add":
                    return (0, tickets_1.openAddMemberModal)(interaction);
                case "notify":
                    return (0, tickets_1.openNotifyModal)(interaction);
                case "close":
                    return (0, tickets_1.closeTicket)(interaction);
                case "delete":
                    return (0, tickets_1.deleteTicketChannel)(interaction);
                default:
                    return;
            }
        case "set":
            if (action === "approve")
                return (0, set_1.handleSetDecision)(interaction, true);
            if (action === "reject")
                return (0, set_1.handleSetDecision)(interaction, false);
            return;
        case "order":
            if (action === "done")
                return (0, encomendas_1.handleOrderAction)(interaction, "done");
            if (action === "cancel")
                return (0, encomendas_1.handleOrderAction)(interaction, "cancel");
            return;
        case "cfg":
            if (action)
                return (0, configurar_1.handlePanelButton)(interaction, action, parseId(interaction, 2));
            return;
        default:
            return;
    }
}
async function handleSelect(interaction) {
    const [scope, action] = interaction.customId.split(":");
    switch (scope) {
        case "cfg":
            if (action === "section")
                return (0, configurar_1.handleSectionSelect)(interaction);
            if (action === "panel")
                return (0, configurar_1.handlePanelSelect)(interaction);
            return;
        case "ticket":
            if (action === "cat")
                return openTicketFromSelect(interaction);
            return;
        case "farm":
            if (action === "item")
                return (0, farm_1.handleFarmItemSelect)(interaction);
            return;
        case "order":
            if (action === "mode")
                return (0, encomendas_1.handleOrderModeSelect)(interaction);
            return;
        default:
            return;
    }
}
async function openTicketFromSelect(interaction) {
    // Reaproveita o fluxo do botão: confirma a categoria escolhida.
    const value = interaction.values[0];
    const { openTicket: open } = await Promise.resolve().then(() => __importStar(require("../modules/tickets")));
    await open(interaction, value);
}
async function handleModal(interaction) {
    const [scope, action] = interaction.customId.split(":");
    switch (scope) {
        case "ticket":
            if (action === "add")
                return (0, tickets_1.handleAddMemberModal)(interaction);
            if (action === "notify")
                return (0, tickets_1.handleNotifyModal)(interaction);
            return;
        case "set":
            if (action === "modal")
                return (0, set_1.handleSetModal)(interaction);
            return;
        case "farm":
            if (action === "deliver")
                return (0, farm_1.handleFarmModal)(interaction);
            return;
        case "order":
            if (action === "modal")
                return (0, encomendas_1.handleOrderModal)(interaction);
            return;
        case "cfgm":
            return (0, configurar_1.handleConfigModal)(interaction);
        default:
            return;
    }
}
async function onInteraction(interaction) {
    try {
        if (interaction.isChatInputCommand()) {
            const command = commands_1.commands.find((c) => c.data.name === interaction.commandName);
            if (!command)
                return;
            await command.execute(interaction, interaction.client);
            return;
        }
        if (interaction.isButton()) {
            await handleButton(interaction);
            return;
        }
        if (interaction.isStringSelectMenu()) {
            await handleSelect(interaction);
            return;
        }
        if (interaction.isModalSubmit()) {
            await handleModal(interaction);
            return;
        }
    }
    catch (error) {
        console.error(`[interaction] erro em ${interaction.type}:`, error);
        const payload = { content: "⚠️ Algo deu errado ao processar esta ação. Tente novamente.", ephemeral: true };
        try {
            if (interaction.isRepliable()) {
                if (interaction.deferred || interaction.replied)
                    await interaction.followUp(payload);
                else
                    await interaction.reply(payload);
            }
        }
        catch {
            /* ignora */
        }
    }
}
async function shutdown() {
    await prisma_1.prisma.$disconnect();
}
//# sourceMappingURL=interactionCreate.js.map