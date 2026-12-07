import { createDecipheriv, scryptSync } from "node:crypto";

const PREFIX = "v1";
const SALT = "zyn-bots-credentials";

/** Mesma derivação usada pelo site (web/lib/secrets.ts). */
function encryptionKey(): Buffer {
  const secret = process.env.BOT_CREDENTIALS_KEY || process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("Defina BOT_CREDENTIALS_KEY ou AUTH_SECRET para descriptografar tokens.");
  }
  return scryptSync(secret, SALT, 32);
}

export function decryptSecret(payload: string): string {
  const [version, ivPart, tagPart, dataPart] = payload.split(":");
  if (version !== PREFIX || !ivPart || !tagPart || !dataPart) {
    throw new Error("Segredo em formato inválido.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivPart, "base64url"));
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataPart, "base64url")), decipher.final()]);
  return decrypted.toString("utf8");
}
