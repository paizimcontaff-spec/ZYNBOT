import "./env";
import { Client, Events, GatewayIntentBits } from "discord.js";
import { commands } from "./commands";
import { onInteraction, shutdown } from "./events/interactionCreate";
import { prisma } from "./lib/prisma";
import { loadClientBotCredentials } from "./lib/clientBots";

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error(`DISCORD_TOKEN ausente. Copie .env.example para .env e preencha.`);
  process.exit(1);
}

const MAIN_TOKEN = token;
/** De quanto em quanto tempo o banco é relido em busca de bots novos/removidos. */
const SYNC_INTERVAL_MS = 15_000;
/** Após falha de login, quanto tempo esperar antes de tentar de novo. */
const RETRY_COOLDOWN_MS = 5 * 60_000;

interface Session {
  client: Client;
  clientId: string;
  /** Servidores (do painel) que usam estas credenciais — para o heartbeat. */
  guildIds: string[];
  targetGuildId: string | null;
  isMain: boolean;
}

const sessions = new Map<string, Session>();
const retryAfter = new Map<string, number>();

function sessionKey(clientId: string, botToken: string): string {
  return `${clientId}:${botToken.slice(-10)}`;
}

/** Marca no banco quando o bot esteve online (usado pelo site como "online/offline"). */
async function markOnline(guildIds: string[]): Promise<void> {
  if (guildIds.length === 0) return;
  await prisma.botCredential
    .updateMany({ where: { guildId: { in: guildIds } }, data: { lastSeenAt: new Date() } })
    .catch((error: unknown) => console.error("[presence] falha ao gravar heartbeat:", error));
}

async function markOffline(guildIds: string[]): Promise<void> {
  if (guildIds.length === 0) return;
  await prisma.botCredential
    .updateMany({ where: { guildId: { in: guildIds } }, data: { lastSeenAt: null } })
    .catch(() => undefined);
}

/** Cria um cliente com os handlers padrão (um por aplicação de bot). */
function createClient(options: {
  label: string;
  clientId: string;
  guildIds: string[];
  targetGuildId: string | null;
  isMain: boolean;
}): Client {
  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  client.once(Events.ClientReady, async (readyClient) => {
    console.log(`Conectado como ${readyClient.user.tag} (${readyClient.guilds.cache.size} servidores) — ${options.label}`);

    // Comandos: no servidor-alvo (instantâneo) ou globais (pode levar até 1h).
    let scopeGuildId = options.isMain
      ? (process.env.DISCORD_DEV_GUILD_ID ?? null)
      : options.targetGuildId;

    // Bot do cliente em um único servidor: registra lá mesmo sem configuração.
    if (!scopeGuildId && !options.isMain && readyClient.guilds.cache.size === 1) {
      const onlyGuild = readyClient.guilds.cache.first();
      if (onlyGuild) {
        scopeGuildId = onlyGuild.id;
        console.log(`${readyClient.user.tag} só está em ${onlyGuild.name} — comandos serão registrados nesse servidor.`);
        await prisma.botCredential
          .updateMany({ where: { guildId: { in: options.guildIds }, targetGuildId: null }, data: { targetGuildId: onlyGuild.id } })
          .catch(() => undefined);
      }
    }

    try {
      if (scopeGuildId) {
        const guild = await readyClient.guilds.fetch(scopeGuildId).catch(() => null);
        if (guild) {
          await guild.commands.set(commands.map((c) => c.data));
          console.log(`Comandos registrados em ${guild.name} para ${readyClient.user.tag} (instantâneo)`);
        } else {
          await readyClient.application?.commands.set(commands.map((c) => c.data));
          console.log(
            `${readyClient.user.tag} não está no servidor ${scopeGuildId}; comandos globais registrados (propagação até 1h).`,
          );
        }
      } else {
        await readyClient.application?.commands.set(commands.map((c) => c.data));
        console.log(`Comandos globais registrados para ${readyClient.user.tag} (propagação pode levar até 1h).`);
      }
    } catch (error) {
      console.error("[commands] falha ao registrar comandos:", error);
    }

    await markOnline(options.guildIds);
  });

  client.on(Events.InteractionCreate, (interaction) => {
    void onInteraction(interaction);
  });

  client.on(Events.GuildCreate, async (guild) => {
    await prisma.guild
      .upsert({
        where: { id: guild.id },
        create: { id: guild.id, name: guild.name, iconUrl: guild.iconURL({ size: 256 }) },
        update: { name: guild.name, iconUrl: guild.iconURL({ size: 256 }) },
      })
      .catch((error: unknown) => console.error("[guild] falha ao registrar guild:", error));
  });

  return client;
}

/** Loga o bot principal (sempre presente, nunca é derrubado pelo supervisor). */
async function loginMain(): Promise<void> {
  const key = sessionKey("main", MAIN_TOKEN);
  const client = createClient({
    label: "bot principal",
    clientId: "main",
    guildIds: [],
    targetGuildId: null,
    isMain: true,
  });

  sessions.set(key, { client, clientId: "main", guildIds: [], targetGuildId: null, isMain: true });
  try {
    await client.login(MAIN_TOKEN);
  } catch (error) {
    sessions.delete(key);
    client.destroy();
    throw error;
  }
}

let syncing = false;

/**
 * Relê as credenciais do banco e deixa o estado dos clientes igual ao que está
 * salvo: conecta bots novos, derruba credenciais removidas e manda heartbeat.
 * É isso que faz o bot cadastrado no site subir sem reiniciar o processo.
 */
async function syncClientBots(): Promise<void> {
  if (syncing) return;
  syncing = true;

  try {
    const credentials = await loadClientBotCredentials(MAIN_TOKEN);
    const desired = new Map<string, (typeof credentials)[number]>();
    for (const credential of credentials) {
      desired.set(sessionKey(credential.clientId, credential.token), credential);
    }

    // 1. Derruba quem saiu do banco (credencial removida ou token trocado).
    for (const [key, session] of sessions) {
      if (session.isMain) continue;
      if (desired.has(key)) {
        const credential = desired.get(key)!;
        session.guildIds = [credential.guildId];
        session.targetGuildId = credential.targetGuildId;
        continue;
      }
      console.log(`Bot ${session.client.user?.tag ?? session.clientId} desconectado (credencial removida ou token alterado).`);
      session.client.destroy();
      sessions.delete(key);
      await markOffline(session.guildIds);
    }

    // 2. Sobe quem ainda não está conectado.
    for (const [key, credential] of desired) {
      if (sessions.has(key)) continue;
      if (Date.now() < (retryAfter.get(key) ?? 0)) continue;

      const client = createClient({
        label: `bot do cliente ${credential.clientId} (servidor ${credential.guildId})`,
        clientId: credential.clientId,
        guildIds: [credential.guildId],
        targetGuildId: credential.targetGuildId,
        isMain: false,
      });
      sessions.set(key, {
        client,
        clientId: credential.clientId,
        guildIds: [credential.guildId],
        targetGuildId: credential.targetGuildId,
        isMain: false,
      });

      try {
        await client.login(credential.token);
        retryAfter.delete(key);
      } catch (error) {
        console.error(
          `Falha ao conectar bot do cliente ${credential.clientId}:`,
          error instanceof Error ? error.message : error,
        );
        client.destroy();
        sessions.delete(key);
        retryAfter.set(key, Date.now() + RETRY_COOLDOWN_MS);
        await markOffline([credential.guildId]);
      }
    }

    // 3. Heartbeat de quem está online.
    await Promise.all(
      [...sessions.values()]
        .filter((session) => !session.isMain && session.client.isReady())
        .map((session) => markOnline(session.guildIds)),
    );
  } catch (error) {
    console.error("[client-bots] falha ao sincronizar credenciais:", error);
  } finally {
    syncing = false;
  }
}

async function main() {
  await prisma.$connect();
  await loginMain();
  console.log(`Sincronização de bots de clientes ativa (a cada 15s).`);
  await syncClientBots();
  setInterval(() => void syncClientBots(), SYNC_INTERVAL_MS);
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    console.log(`\nEncerrando (${signal})…`);
    for (const session of sessions.values()) session.client.destroy();
    void shutdown().finally(() => process.exit(0));
  });
}

main().catch((error) => {
  console.error(`Falha ao iniciar o bot:`, error);
  process.exit(1);
});
