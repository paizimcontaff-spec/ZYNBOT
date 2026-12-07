import {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  type ButtonInteraction,
  type Interaction,
  type ModalSubmitInteraction,
  type StringSelectMenuInteraction,
} from "discord.js";
import { commands } from "../commands";
import { prisma } from "../lib/prisma";
import { getPanel } from "../lib/panelTemplate";
import { openTicket, claimTicket, openAddMemberModal, handleAddMemberModal, openNotifyModal, handleNotifyModal, closeTicket, deleteTicketChannel } from "../modules/tickets";
import { openSetModal, handleSetModal, handleSetDecision } from "../modules/set";
import { openFarmDeliver, handleFarmItemSelect, handleFarmModal } from "../modules/farm";
import { togglePonto } from "../modules/ponto";
import { openOrderMode, handleOrderModeSelect, handleOrderModal, handleOrderAction } from "../modules/encomendas";
import { handleBauButton, handleStockItemSelect, handleStockModal, openBau } from "../modules/stock";
import { openAbsenceModal, handleAbsenceModal } from "../modules/absence";
import { handleActionButton } from "../modules/actions";
import { handleOrderStatus } from "../modules/orders";
import {
  handleConfigModal,
  handlePanelButton,
  handlePanelSelect,
  handleSectionSelect,
} from "../modules/configurar";
import { emoji } from "../lib/emojis";

function parseId(interaction: ButtonInteraction, index: number): string | undefined {
  return interaction.customId.split(":")[index];
}

async function handleButton(interaction: ButtonInteraction): Promise<unknown> {
  const [scope, action] = interaction.customId.split(":");
  if (!scope) return;

  switch (scope) {
    case "panel":
      switch (action) {
        case "tickets": {
          if (!interaction.guild) return;
          const { config } = await getPanel(interaction.guild.id, "TICKETS");
          if (config.categories.length > 1) {
            return interaction.reply({
              content: "Qual o motivo do seu atendimento?",
              components: [
                new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
                  new StringSelectMenuBuilder()
                    .setCustomId("ticket:cat")
                    .setPlaceholder("Escolha a categoria")
                    .addOptions(
                      config.categories.slice(0, 25).map((c) => ({
                        label: c.label.slice(0, 100),
                        value: c.value.slice(0, 100),
                        emoji: c.emoji || undefined,
                      })),
                    ),
                ),
              ],
              ephemeral: true,
            });
          }
          return openTicket(interaction, config.categories[0]?.value);
        }
        case "set":
          return openSetModal(interaction);
        case "farm":
          return openFarmDeliver(interaction);
        case "ponto":
          return togglePonto(interaction);
        case "encomendas":
          return openOrderMode(interaction);
        case "bau":
          return openBau(interaction);
        case "ausencia":
          return openAbsenceModal(interaction);
        default:
          return;
      }
    case "ticket":
      switch (action) {
        case "claim":
          return claimTicket(interaction);
        case "add":
          return openAddMemberModal(interaction);
        case "notify":
          return openNotifyModal(interaction);
        case "close":
          return closeTicket(interaction);
        case "delete":
          return deleteTicketChannel(interaction);
        default:
          return;
      }
    case "set":
      if (action === "approve") return handleSetDecision(interaction, true);
      if (action === "reject") return handleSetDecision(interaction, false);
      return;
    case "order":
      if (action === "done") return handleOrderAction(interaction, "done");
      if (action === "cancel") return handleOrderAction(interaction, "cancel");
      if ((action === "prod" || action === "deliver") && parseId(interaction, 2)) {
        return handleOrderStatus(interaction, action, parseId(interaction, 2) as string);
      }
      return;
    case "stock":
      if (action) return handleBauButton(interaction, action);
      return;
    case "action":
      if (action && parseId(interaction, 2)) return handleActionButton(interaction, action, parseId(interaction, 2) as string);
      return;
    case "absence":
      if (action === "open") return openAbsenceModal(interaction);
      return;
    case "cfg":
      if (action) return handlePanelButton(interaction, action, parseId(interaction, 2));
      return;
    default:
      return;
  }
}

async function handleSelect(interaction: StringSelectMenuInteraction): Promise<unknown> {
  const [scope, action] = interaction.customId.split(":");
  switch (scope) {
    case "cfg":
      if (action === "section") return handleSectionSelect(interaction);
      if (action === "panel") return handlePanelSelect(interaction);
      return;
    case "ticket":
      if (action === "cat") return openTicketFromSelect(interaction);
      return;
    case "farm":
      if (action === "item") return handleFarmItemSelect(interaction);
      return;
    case "order":
      if (action === "mode") return handleOrderModeSelect(interaction);
      return;
    case "stock":
      if (action === "deposit" || action === "withdraw") return handleStockItemSelect(interaction, action);
      return;
    default:
      return;
  }
}

async function openTicketFromSelect(interaction: StringSelectMenuInteraction) {
  // Reaproveita o fluxo do botão: confirma a categoria escolhida.
  const value = interaction.values[0];
  const { openTicket: open } = await import("../modules/tickets");
  await open(interaction as unknown as ButtonInteraction, value);
}

async function handleModal(interaction: ModalSubmitInteraction): Promise<unknown> {
  const [scope, action] = interaction.customId.split(":");
  switch (scope) {
    case "ticket":
      if (action === "add") return handleAddMemberModal(interaction);
      if (action === "notify") return handleNotifyModal(interaction);
      return;
    case "set":
      if (action === "modal") return handleSetModal(interaction);
      return;
    case "farm":
      if (action === "deliver") return handleFarmModal(interaction);
      return;
    case "order":
      if (action === "modal") return handleOrderModal(interaction);
      return;
    case "stock":
      if (action === "deposit" || action === "withdraw") return handleStockModal(interaction, action);
      return;
    case "absence":
      if (action === "modal") return handleAbsenceModal(interaction);
      return;
    case "cfgm":
      return handleConfigModal(interaction);
    default:
      return;
  }
}

export async function onInteraction(interaction: Interaction): Promise<void> {
  try {
    if (interaction.isChatInputCommand()) {
      const command = commands.find((c) => c.data.name === interaction.commandName);
      if (!command) return;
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
  } catch (error) {
    console.error(`[interaction] erro em ${interaction.type}:`, error);
    const payload = { content: `${emoji("warning")} Algo deu errado ao processar esta ação. Tente novamente.`, ephemeral: true };
    try {
      if (interaction.isRepliable()) {
        if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
        else await interaction.reply(payload);
      }
    } catch {
      /* ignora */
    }
  }
}

export async function shutdown(): Promise<void> {
  await prisma.$disconnect();
}
