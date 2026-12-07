import { resolve } from "node:path";
import { config } from "dotenv";

// `bot/../.env` = raiz do monorepo (variáveis compartilhadas com o site).
config({ path: resolve(__dirname, "../../.env") });
// `bot/.env` local, se existir (não sobrescreve o que já veio da raiz).
config();
