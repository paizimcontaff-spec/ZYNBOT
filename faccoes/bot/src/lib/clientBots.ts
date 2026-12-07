import { prisma } from "./prisma";
import { decryptSecret } from "./secrets";

export interface ClientBotCredential {
  /** Servidor do painel (chave da credencial). */
  guildId: string;
  clientId: string;
  token: string;
  applicationName: string | null;
  botTag: string | null;
  /** Servidor onde a aplicação do cliente está — se vazio, usa comandos globais. */
  targetGuildId: string | null;
}

/**
 * Credenciais das aplicações próprias dos clientes, cadastradas no dashboard.
 * Um token repetido em vários servidores aparece uma única vez.
 */
export async function loadClientBotCredentials(mainToken: string): Promise<ClientBotCredential[]> {
  const rows = await prisma.botCredential.findMany({ orderBy: { createdAt: "asc" } });

  const seen = new Set<string>([mainToken]);
  const result: ClientBotCredential[] = [];

  for (const row of rows) {
    try {
      const token = decryptSecret(row.tokenCipher);
      if (!token || seen.has(token)) continue;
      seen.add(token);
      result.push({
        guildId: row.guildId,
        clientId: row.clientId,
        token,
        applicationName: row.applicationName,
        botTag: row.botTag,
        targetGuildId: row.targetGuildId ?? null,
      });
    } catch (error) {
      console.error(`[client-bots] não foi possível ler o token do servidor ${row.guildId}:`, error);
    }
  }

  return result;
}
