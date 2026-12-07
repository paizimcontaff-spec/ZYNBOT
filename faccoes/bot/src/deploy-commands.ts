import "./env";
import { REST, Routes } from "discord.js";
import { commands } from "./commands";

const token = process.env.DISCORD_TOKEN;
const clientId = process.env.DISCORD_CLIENT_ID;
const devGuild = process.env.DISCORD_DEV_GUILD_ID;

if (!token || !clientId) {
  console.error(`Defina DISCORD_TOKEN e DISCORD_CLIENT_ID no .env.`);
  process.exit(1);
}

const body = commands.map((command) => command.data.toJSON());
const rest = new REST({ version: "10" }).setToken(token);

async function main() {
  if (devGuild) {
    await rest.put(Routes.applicationGuildCommands(clientId as string, devGuild), { body });
    console.log(`${body.length} comandos registrados no servidor ${devGuild}.`);
  } else {
    await rest.put(Routes.applicationCommands(clientId as string), { body });
    console.log(`${body.length} comandos globais registrados.`);
  }
}

main().catch((error) => {
  console.error(`Falha ao registrar comandos:`, error);
  process.exit(1);
});
