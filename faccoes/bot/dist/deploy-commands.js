"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("./env");
const discord_js_1 = require("discord.js");
const commands_1 = require("./commands");
const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const devGuild = process.env.DISCORD_DEV_GUILD_ID;
if (!token || !clientId) {
    console.error("❌ Defina DISCORD_TOKEN e DISCORD_CLIENT_ID no .env.");
    process.exit(1);
}
const body = commands_1.commands.map((command) => command.data.toJSON());
const rest = new discord_js_1.REST({ version: "10" }).setToken(token);
async function main() {
    if (devGuild) {
        await rest.put(discord_js_1.Routes.applicationGuildCommands(clientId, devGuild), { body });
        console.log(`✅ ${body.length} comandos registrados no servidor ${devGuild}.`);
    }
    else {
        await rest.put(discord_js_1.Routes.applicationCommands(clientId), { body });
        console.log(`✅ ${body.length} comandos globais registrados.`);
    }
}
main().catch((error) => {
    console.error("❌ Falha ao registrar comandos:", error);
    process.exit(1);
});
//# sourceMappingURL=deploy-commands.js.map