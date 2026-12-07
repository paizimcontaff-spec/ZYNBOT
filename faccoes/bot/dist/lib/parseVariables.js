"use strict";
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
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatDate = formatDate;
exports.formatTime = formatTime;
exports.makeContext = makeContext;
exports.parseVariables = parseVariables;
const TIME_ZONE = "America/Sao_Paulo";
function formatDate(date = new Date()) {
    return new Intl.DateTimeFormat("pt-BR", {
        timeZone: TIME_ZONE,
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
    }).format(date);
}
function formatTime(date = new Date()) {
    return new Intl.DateTimeFormat("pt-BR", {
        timeZone: TIME_ZONE,
        hour: "2-digit",
        minute: "2-digit",
    }).format(date);
}
/** Normaliza o contexto: deriva apelidos e dados de data/hora automaticamente. */
function makeContext(partial = {}, date = new Date()) {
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
function parseVariables(template, ctx) {
    if (!template)
        return "";
    return template.replace(/\{([a-zA-Z_]+)\}/g, (match, rawKey) => {
        const key = rawKey.toLowerCase();
        if (!(key in ctx))
            return match;
        const value = ctx[key];
        if (value === undefined || value === null || value === "")
            return match;
        return value;
    });
}
//# sourceMappingURL=parseVariables.js.map