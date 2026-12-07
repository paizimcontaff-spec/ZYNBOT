"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("./env");
const discord_js_1 = require("discord.js");
const commands_1 = require("./commands");
const interactionCreate_1 = require("./events/interactionCreate");
const prisma_1 = require("./lib/prisma");
const token = process.env.DISCORD_TOKEN;
if (!token) {
    console.error("❌ DISCORD_TOKEN ausente. Copie .env.example para .env e preencha.");
    process.exit(1);
}
const client = new discord_js_1.Client({
    intents: [discord_js_1.GatewayIntentBits.Guilds],
});
client.once(discord_js_1.Events.ClientReady, async (readyClient) => {
    console.log(`✅ Conectado como ${readyClient.user.tag} (${readyClient.guilds.cache.size} servidores)`);
    const devGuild = process.env.DISCORD_DEV_GUILD_ID;
    try {
        if (devGuild) {
            const guild = await readyClient.guilds.fetch(devGuild);
            await guild.commands.set(commands_1.commands.map((c) => c.data));
            console.log(`🔧 Comandos registrados no servidor de desenvolvimento ${guild.name}`);
        }
        else {
            await readyClient.application?.commands.set(commands_1.commands.map((c) => c.data));
            console.log("🌐 Comandos globais registrados (propagação pode levar até 1h).");
        }
    }
    catch (error) {
        console.error("[commands] falha ao registrar comandos:", error);
    }
});
client.on(discord_js_1.Events.InteractionCreate, (interaction) => {
    void (0, interactionCreate_1.onInteraction)(interaction);
});
client.on(discord_js_1.Events.GuildCreate, async (guild) => {
    await prisma_1.prisma.guild
        .upsert({
        where: { id: guild.id },
        create: { id: guild.id, name: guild.name, iconUrl: guild.iconURL({ size: 256 }) },
        update: { name: guild.name, iconUrl: guild.iconURL({ size: 256 }) },
    })
        .catch((error) => console.error("[guild] falha ao registrar guild:", error));
});
async function main() {
    await prisma_1.prisma.$connect();
    await client.login(token);
}
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        console.log(`\n👋 Encerrando (${signal})…`);
        client.destroy();
        void (0, interactionCreate_1.shutdown)().finally(() => process.exit(0));
    });
}
main().catch((error) => {
    console.error("❌ Falha ao iniciar o bot:", error);
    process.exit(1);
});
//# sourceMappingURL=index.js.map