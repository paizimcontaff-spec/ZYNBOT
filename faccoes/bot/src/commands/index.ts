import {
  SlashCommandBuilder,
  EmbedBuilder,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
} from "discord.js";
import type { Command } from "../types";
import { executeConfigurar } from "../modules/configurar";
import { buildRanking } from "../modules/farm";
import { ensureGuild } from "../lib/guild";
import type { PanelType } from "../lib/panelTemplate";
import {
  executeConfigMetas,
  executeMinhaMeta,
  executeRankingFarm,
  executeWeekClose,
} from "../modules/farm";
import { changeRank, exonerate, showFicha } from "../modules/hierarchy";
import { executeBauConfig, executeEstoque } from "../modules/stock";
import { executeCaixa, executeCashChange, executeLavagem } from "../modules/finance";
import { executeCalculadora, executeNovaEncomenda } from "../modules/orders";
import { executeAdv, executeRemoveAdv } from "../modules/warnings";
import {
  executeCreateAction,
  executeFinishAction,
  executeRadio,
  executeSetRadio,
  executeStartAction,
} from "../modules/actions";
import { executeConfigCanais, executeConfigCargos } from "../modules/config";
import { emoji } from "../lib/emojis";

const guildOnly = <T extends { setDMPermission: (value: boolean) => unknown }>(builder: T): T => {
  builder.setDMPermission(false);
  return builder;
};

export const configurar: Command = {
  data: new SlashCommandBuilder()
    .setName("configurar")
    .setDescription("Abre o painel administrativo white-label da facção")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false),
  execute: async (interaction: ChatInputCommandInteraction) => executeConfigurar(interaction),
};

export const ranking: Command = {
  data: guildOnly(new SlashCommandBuilder().setName("ranking").setDescription("Mostra o ranking de farm da semana e o progresso da meta")),
  execute: async (interaction: ChatInputCommandInteraction) => {
    if (!interaction.guild) {
      return interaction.reply({ content: "Use dentro de um servidor.", ephemeral: true });
    }
    await interaction.deferReply();
    const cfg = await ensureGuild(interaction.guild);
    const embed = await buildRanking(interaction.guild.id, cfg.factionName, cfg.weeklyGoalPoints);
    return interaction.editReply({ embeds: [embed] });
  },
};

const PANEL_CHOICES = [
  { name: "Recrutamento (Set)", value: "SET" },
  { name: "Farm", value: "FARM" },
  { name: "Baú / Estoque", value: "BAU" },
  { name: "Ausências", value: "AUSENCIA" },
  { name: "Encomendas", value: "ENCOMENDAS" },
  { name: "Tickets", value: "TICKETS" },
  { name: "Bate-Ponto", value: "PONTO" },
] as const;

export const painel: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("setup-painel")
      .setDescription("Publica um painel com botões neste canal")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addStringOption((option) =>
        option.setName("tipo").setDescription("Qual painel publicar").setRequired(true).addChoices(...PANEL_CHOICES),
      )
      .addChannelOption((option) =>
        option.setName("canal").setDescription("Canal onde publicar (padrão: este canal)").setRequired(false),
      ),
  ),
  execute: async (interaction: ChatInputCommandInteraction) => {
    if (!interaction.guild) {
      return interaction.reply({ content: "Use dentro de um servidor.", ephemeral: true });
    }
    const type = interaction.options.getString("tipo", true) as PanelType;
    const channelId = interaction.options.getChannel("canal")?.id ?? interaction.channelId;
    if (!channelId) {
      return interaction.reply({ content: "Não encontrei o canal para publicar.", ephemeral: true });
    }
    await interaction.deferReply({ ephemeral: true });

    const { publishPanel } = await import("../lib/publishPanel");
    const result = await publishPanel(interaction.client, interaction.guild, type, channelId);

    return interaction.editReply(
      result.ok
        ? { embeds: [new EmbedBuilder().setColor(0x57f287).setDescription(`${emoji("rocket")} Painel **${type}** publicado em <#${channelId}>.`)] }
        : { embeds: [new EmbedBuilder().setColor(0xed4245).setDescription(`${emoji("warning")} ${result.error}`)] },
    );
  },
};

export const promover: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("promover")
      .setDescription("Sobe um degrau na hierarquia da facção")
      .addUserOption((option) => option.setName("usuario").setDescription("Quem será promovido").setRequired(true))
      .addStringOption((option) => option.setName("motivo").setDescription("Motivo da promoção").setRequired(false)),
  ),
  execute: async (interaction) => changeRank(interaction, 1),
};

export const rebaixar: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("rebaixar")
      .setDescription("Desce um degrau na hierarquia da facção")
      .addUserOption((option) => option.setName("usuario").setDescription("Quem será rebaixado").setRequired(true))
      .addStringOption((option) => option.setName("motivo").setDescription("Motivo do rebaixamento").setRequired(false)),
  ),
  execute: async (interaction) => changeRank(interaction, -1),
};

export const pd: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("pd")
      .setDescription("Exonera o membro: remove cargos, reseta apelido e registra o motivo")
      .addUserOption((option) => option.setName("usuario").setDescription("Quem será exonerado").setRequired(true))
      .addStringOption((option) => option.setName("motivo").setDescription("Motivo da exoneração").setRequired(true)),
  ),
  execute: async (interaction) => exonerate(interaction),
};

export const ficha: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("ficha")
      .setDescription("Mostra o histórico completo de um membro")
      .addUserOption((option) => option.setName("usuario").setDescription("Membro (padrão: você)").setRequired(false)),
  ),
  execute: async (interaction) => showFicha(interaction),
};

export const minhaMeta: Command = {
  data: guildOnly(new SlashCommandBuilder().setName("minha-meta").setDescription("Seu progresso de farm na semana, com barra de progresso")),
  execute: async (interaction) => executeMinhaMeta(interaction),
};

export const configMetas: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("config-metas")
      .setDescription("Define a meta semanal e cadastra/atualiza itens de farm")
      .addIntegerOption((option) => option.setName("meta").setDescription("Pontos da meta semanal").setMinValue(0).setRequired(false))
      .addStringOption((option) => option.setName("item").setDescription("Nome do item de farm").setRequired(false))
      .addIntegerOption((option) => option.setName("pontos").setDescription("Pontos por unidade do item").setMinValue(0).setRequired(false))
      .addStringOption((option) => option.setName("unidade").setDescription("Unidade (un, kg, sacas)").setRequired(false)),
  ),
  execute: async (interaction) => executeConfigMetas(interaction),
};

export const rankingFarm: Command = {
  data: guildOnly(new SlashCommandBuilder().setName("ranking-farm").setDescription("Top 10 de farm da semana")),
  execute: async (interaction) => executeRankingFarm(interaction),
};

export const fecharSemana: Command = {
  data: guildOnly(new SlashCommandBuilder().setName("fechar-semana").setDescription("Relatório de quem bateu ou não a meta + reset do ranking")),
  execute: async (interaction) => executeWeekClose(interaction),
};

export const estoque: Command = {
  data: guildOnly(new SlashCommandBuilder().setName("estoque").setDescription("Mostra o estoque do baú e alerta de itens no mínimo")),
  execute: async (interaction) => executeEstoque(interaction),
};

export const bauConfig: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("bau-config")
      .setDescription("Cadastra um item do baú, o mínimo e o estoque inicial")
      .addStringOption((option) => option.setName("item").setDescription("Nome do item").setRequired(true))
      .addIntegerOption((option) => option.setName("minimo").setDescription("Quantidade mínima antes do alerta").setMinValue(0).setRequired(false))
      .addIntegerOption((option) => option.setName("quantidade").setDescription("Estoque inicial").setMinValue(0).setRequired(false))
      .addStringOption((option) => option.setName("unidade").setDescription("Unidade (un, kg, caixas)").setRequired(false))
      .addStringOption((option) => option.setName("emoji").setDescription("Emoji do item").setRequired(false)),
  ),
  execute: async (interaction) => executeBauConfig(interaction),
};

export const novaEncomenda: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("nova-encomenda")
      .setDescription("Registra uma encomenda com botões de produção e entrega")
      .addUserOption((option) => option.setName("cliente").setDescription("Cliente da encomenda").setRequired(true))
      .addStringOption((option) => option.setName("item").setDescription("Item encomendado").setRequired(true))
      .addStringOption((option) => option.setName("valor").setDescription("Valor total (ex: 15000)").setRequired(true))
      .addIntegerOption((option) => option.setName("quantidade").setDescription("Quantidade").setMinValue(1).setRequired(false))
      .addBooleanOption((option) => option.setName("parceria").setDescription("Preço de parceria").setRequired(false)),
  ),
  execute: async (interaction) => executeNovaEncomenda(interaction),
};

export const calculadora: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("calculadora")
      .setDescription("Calcula preço com desconto de parceria e comissão do vendedor")
      .addStringOption((option) => option.setName("valor").setDescription("Valor cheio (ex: 15000)").setRequired(true))
      .addIntegerOption((option) => option.setName("desconto").setDescription("Desconto de parceria (%)").setMinValue(0).setMaxValue(100).setRequired(false))
      .addIntegerOption((option) => option.setName("comissao").setDescription("Comissão do vendedor (%)").setMinValue(0).setMaxValue(100).setRequired(false))
      .addUserOption((option) => option.setName("vendedor").setDescription("Vendedor (padrão: você)").setRequired(false)),
  ),
  execute: async (interaction) => executeCalculadora(interaction),
};

export const criarAcao: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("criar-acao")
      .setDescription("Cria uma ação com lista de participantes e botões")
      .addStringOption((option) => option.setName("nome").setDescription("Nome da ação").setRequired(true))
      .addIntegerOption((option) => option.setName("vagas").setDescription("Número de vagas (0 = ilimitado)").setMinValue(0).setRequired(false))
      .addStringOption((option) => option.setName("horario").setDescription("Horário previsto").setRequired(false))
      .addStringOption((option) => option.setName("armamento").setDescription("Armamento exigido").setRequired(false)),
  ),
  execute: async (interaction) => executeCreateAction(interaction),
};

export const iniciarAcao: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("iniciar-acao")
      .setDescription("Cria a voz privada e envia a rádio por DM aos escalados")
      .addStringOption((option) => option.setName("acao").setDescription("ID da ação (padrão: a última aberta)").setRequired(false)),
  ),
  execute: async (interaction) => executeStartAction(interaction),
};

export const finalizarAcao: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("finalizar-acao")
      .setDescription("Fecha a ação, apaga a voz e soma o lucro ao caixa")
      .addStringOption((option) => option.setName("resultado").setDescription("Resultado da ação").setRequired(true).addChoices(
        { name: "Vitória", value: "vitoria" },
        { name: "Derrota", value: "derrota" },
      ))
      .addStringOption((option) => option.setName("acao").setDescription("ID da ação (padrão: a última em andamento)").setRequired(false))
      .addStringOption((option) => option.setName("lucro").setDescription("Lucro da ação (ex: 25000)").setRequired(false)),
  ),
  execute: async (interaction) => executeFinishAction(interaction),
};

export const setRadio: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("set-radio")
      .setDescription("Define a frequência de rádio usada nas ações")
      .addStringOption((option) => option.setName("frequencia").setDescription("Ex: 124.5").setRequired(true)),
  ),
  execute: async (interaction) => executeSetRadio(interaction),
};

export const radio: Command = {
  data: guildOnly(new SlashCommandBuilder().setName("radio").setDescription("Mostra a frequência (só membros, resposta privada)")),
  execute: async (interaction) => executeRadio(interaction),
};

export const caixa: Command = {
  data: guildOnly(new SlashCommandBuilder().setName("caixa").setDescription("Mostra o saldo e as últimas movimentações do caixa")),
  execute: async (interaction) => executeCaixa(interaction),
};

export const caixaAdd: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("caixa-add")
      .setDescription("Adiciona dinheiro ao caixa da facção")
      .addStringOption((option) => option.setName("valor").setDescription("Valor (ex: 1500)").setRequired(true))
      .addStringOption((option) => option.setName("motivo").setDescription("Motivo da entrada").setRequired(false)),
  ),
  execute: async (interaction) => executeCashChange(interaction, "IN"),
};

export const caixaRem: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("caixa-rem")
      .setDescription("Retira dinheiro do caixa da facção")
      .addStringOption((option) => option.setName("valor").setDescription("Valor (ex: 1500)").setRequired(true))
      .addStringOption((option) => option.setName("motivo").setDescription("Motivo da saída").setRequired(false)),
  ),
  execute: async (interaction) => executeCashChange(interaction, "OUT"),
};

export const lavagem: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("lavagem")
      .setDescription("Divide o valor lavado entre facção e membro e lança no caixa")
      .addStringOption((option) => option.setName("valor").setDescription("Valor lavado (ex: 25000)").setRequired(true))
      .addIntegerOption((option) => option.setName("faccao").setDescription("Porcentagem da facção (padrão 30)").setMinValue(0).setMaxValue(100).setRequired(false))
      .addUserOption((option) => option.setName("membro").setDescription("Membro que lavou (padrão: você)").setRequired(false)),
  ),
  execute: async (interaction) => executeLavagem(interaction),
};

export const adv: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("adv")
      .setDescription("Aplica advertência (3 ativas = PD automático)")
      .addUserOption((option) => option.setName("usuario").setDescription("Quem recebe a advertência").setRequired(true))
      .addStringOption((option) => option.setName("motivo").setDescription("Motivo").setRequired(true)),
  ),
  execute: async (interaction) => executeAdv(interaction),
};

export const removerAdv: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("remover-adv")
      .setDescription("Remove a advertência mais recente do membro")
      .addUserOption((option) => option.setName("usuario").setDescription("Membro").setRequired(true)),
  ),
  execute: async (interaction) => executeRemoveAdv(interaction),
};

export const configCargos: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("config-cargos")
      .setDescription("Monta a escada de cargos da facção (usada em /promover e /rebaixar)")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addRoleOption((option) => option.setName("cargo").setDescription("Cargo que entra na escada").setRequired(false))
      .addIntegerOption((option) => option.setName("nivel").setDescription("Nível do cargo (1 = mais baixo)").setMinValue(1).setRequired(false))
      .addStringOption((option) => option.setName("nome").setDescription("Nome exibido no apelido").setRequired(false))
      .addBooleanOption((option) => option.setName("remover").setDescription("Remover o cargo da escada").setRequired(false))
      .addRoleOption((option) => option.setName("cargo_inicial").setDescription("Cargo dado ao aprovar o set").setRequired(false)),
  ),
  execute: async (interaction) => executeConfigCargos(interaction),
};

export const configCanais: Command = {
  data: guildOnly(
    new SlashCommandBuilder()
      .setName("config-canais")
      .setDescription("Configura os canais do bot direto pelo Discord")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
      .addChannelOption((option) => option.setName("logs").setDescription("Canal de logs gerais").setRequired(false))
      .addChannelOption((option) => option.setName("fichas").setDescription("Canal de aprovação de fichas").setRequired(false))
      .addChannelOption((option) => option.setName("farm").setDescription("Canal de log de farm").setRequired(false))
      .addChannelOption((option) => option.setName("ranking").setDescription("Canal de ranking").setRequired(false))
      .addChannelOption((option) => option.setName("ausencias").setDescription("Canal de ausências").setRequired(false))
      .addChannelOption((option) => option.setName("estoque").setDescription("Canal de alerta de estoque").setRequired(false))
      .addChannelOption((option) => option.setName("caixa").setDescription("Canal de log do caixa").setRequired(false))
      .addChannelOption((option) => option.setName("acoes").setDescription("Categoria para as vozes das ações").setRequired(false))
      .addChannelOption((option) => option.setName("tickets").setDescription("Categoria dos tickets").setRequired(false))
      .addChannelOption((option) => option.setName("arquivo").setDescription("Categoria de arquivamento de tickets").setRequired(false))
      .addChannelOption((option) => option.setName("ponto").setDescription("Canal do painel de ponto").setRequired(false)),
  ),
  execute: async (interaction) => executeConfigCanais(interaction),
};

export const commands: Command[] = [
  configurar,
  painel,
  ranking,
  rankingFarm,
  minhaMeta,
  configMetas,
  fecharSemana,
  promover,
  rebaixar,
  pd,
  ficha,
  estoque,
  bauConfig,
  novaEncomenda,
  calculadora,
  criarAcao,
  iniciarAcao,
  finalizarAcao,
  setRadio,
  radio,
  caixa,
  caixaAdd,
  caixaRem,
  lavagem,
  adv,
  removerAdv,
  configCargos,
  configCanais,
];

export const commandNames = commands.map((command) => command.data.name);
