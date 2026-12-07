"use strict";
/** Utilidades de guild, semana e formatação. */
Object.defineProperty(exports, "__esModule", { value: true });
exports.weekKey = weekKey;
exports.formatMinutes = formatMinutes;
exports.formatBRL = formatBRL;
exports.progressBar = progressBar;
exports.protocol = protocol;
exports.slugifyChannelName = slugifyChannelName;
function weekKey(date = new Date()) {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}
function formatMinutes(minutes) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `${h}h ${String(m).padStart(2, "0")}min`;
}
function formatBRL(cents) {
    return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
function progressBar(current, goal, size = 12) {
    if (goal <= 0)
        return "▱".repeat(size) + " sem meta definida";
    const ratio = Math.max(0, Math.min(1, current / goal));
    const filled = Math.round(ratio * size);
    return `${"▰".repeat(filled)}${"▱".repeat(size - filled)} ${Math.round(ratio * 100)}%`;
}
function protocol() {
    return `${Date.now().toString(36).slice(-5).toUpperCase()}${Math.floor(Math.random() * 900 + 100)}`;
}
/** Limpa um padrão de nome/tópico para o Discord (minúsculas, sem espaços). */
function slugifyChannelName(value) {
    return value
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9\-]+/g, "-")
        .replace(/-{2,}/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 90);
}
//# sourceMappingURL=format.js.map