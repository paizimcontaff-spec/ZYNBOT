"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createTranscript = createTranscript;
const discord_js_1 = require("discord.js");
const promises_1 = require("node:fs/promises");
const node_path_1 = require("node:path");
function escapeHtml(value) {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}
/**
 * Gera uma transcrição HTML autocontida (sem dependências externas) a partir
 * das mensagens do canal do ticket. Também grava uma cópia em `data/transcripts`.
 */
async function createTranscript(channel, meta) {
    const messages = [];
    let lastId;
    // Coleta até 1000 mensagens, das mais antigas para as mais novas.
    for (let page = 0; page < 20; page += 1) {
        const batch = await channel.messages.fetch({ limit: 50, before: lastId });
        if (batch.size === 0)
            break;
        lastId = batch.last()?.id;
        for (const msg of batch.values()) {
            const time = new Date(msg.createdTimestamp).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
            const attachments = msg.attachments.map((a) => `<a href="${a.url}" target="_blank">${escapeHtml(a.name)}</a>`);
            const images = msg.attachments
                .filter((a) => (a.contentType ?? "").startsWith("image/"))
                .map((a) => `<img src="${a.url}" alt="${escapeHtml(a.name)}" />`);
            messages.push(`
      <article class="msg">
        <header>
          <img class="avatar" src="${msg.author.displayAvatarURL({ size: 64, extension: "png" })}" alt="" />
          <span class="author">${escapeHtml(msg.author.username)}</span>
          <time>${escapeHtml(time)}</time>
        </header>
        <div class="body">${escapeHtml(msg.content).replace(/\n/g, "<br />") || "<em>(anexo)</em>"}</div>
        ${attachments.length ? `<div class="files">${attachments.join(" ")}</div>` : ""}
        ${images.join("")}
      </article>`);
        }
        if (batch.size < 50)
            break;
    }
    const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8" />
<title>Transcrição ${escapeHtml(meta.protocol)} — ${escapeHtml(meta.guildName)}</title>
<style>
  :root{color-scheme:dark}
  body{margin:0;padding:32px;background:#14151a;color:#dcddde;font:15px/1.5 "Segoe UI",system-ui,sans-serif}
  h1{font-size:20px;margin:0 0 4px}
  .sub{color:#8f9199;font-size:13px;margin-bottom:24px}
  .msg{background:#1e1f25;border-radius:8px;padding:12px 16px;margin-bottom:10px;max-width:820px}
  header{display:flex;align-items:center;gap:10px;margin-bottom:6px}
  .avatar{width:28px;height:28px;border-radius:50%}
  .author{font-weight:600;color:#fff}
  time{color:#8f9199;font-size:12px}
  .body{white-space:pre-wrap;word-break:break-word}
  .files{font-size:13px;margin-top:6px}
  a{color:#7c8cff}
  img{max-width:420px;border-radius:6px;margin-top:8px;display:block}
</style></head>
<body>
  <h1>Transcrição do ticket</h1>
  <div class="sub">${escapeHtml(meta.guildName)} · protocolo ${escapeHtml(meta.protocol)} · ${messages.length} mensagens</div>
  ${messages.reverse().join("\n")}
</body></html>`;
    const buffer = Buffer.from(html, "utf8");
    const fileName = `transcript-${meta.protocol}.html`;
    let savedPath = null;
    try {
        const dir = (0, node_path_1.resolve)(process.cwd(), "data", "transcripts");
        await (0, promises_1.mkdir)(dir, { recursive: true });
        const filePath = (0, node_path_1.resolve)(dir, fileName);
        await (0, promises_1.writeFile)(filePath, buffer);
        savedPath = filePath;
    }
    catch (error) {
        console.error("[transcript] não foi possível salvar em disco:", error);
    }
    return { attachment: new discord_js_1.AttachmentBuilder(buffer, { name: fileName }), fileName, savedPath };
}
//# sourceMappingURL=transcript.js.map