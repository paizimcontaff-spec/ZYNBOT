/**
 * Parser de variáveis (placeholders) usado em todos os textos do bot.
 *
 * Suporta: {user} {user_mention} {user_id} {username} {guild_name}
 *          {faccao_nome} {faccao_tag} {categoria} {protocolo} {data} {hora}
 *          {rp_nome} {rp_id} {recrutador}
 *
 * Placeholders desconhecidos são preservados no texto (não somem), para que o
 * administrador perceba o erro de digitação em vez de ver um texto silencioso.
 */

export interface VariableContext {
  user?: string;
  username?: string;
  user_id?: string;
  user_mention?: string;
  guild_name?: string;
  faccao_nome?: string;
  faccao_tag?: string;
  categoria?: string;
  protocolo?: string;
  data?: string;
  hora?: string;
  rp_nome?: string;
  rp_id?: string;
  recrutador?: string;
  [key: string]: string | undefined;
}

const TIME_ZONE = "America/Sao_Paulo";

export function formatDate(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export function formatTime(date: Date = new Date()): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Normaliza o contexto: deriva apelidos e dados de data/hora automaticamente. */
export function makeContext(partial: VariableContext = {}, date: Date = new Date()): VariableContext {
  const username = partial.username ?? partial.user ?? "";
  const userId = partial.user_id ?? "";
  return {
    data: formatDate(date),
    hora: formatTime(date),
    ...partial,
    user: username,
    username,
    user_id: userId,
    user_mention: partial.user_mention ?? (userId ? `<@${userId}>` : ""),
  };
}

export function parseVariables(template: string | null | undefined, ctx: VariableContext): string {
  if (!template) return "";
  return template.replace(/\{([a-zA-Z_]+)\}/g, (match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    if (!(key in ctx)) return match;
    const value = ctx[key];
    if (value === undefined || value === null || value === "") return match;
    return value;
  });
}
