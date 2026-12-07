"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const node_path_1 = require("node:path");
const dotenv_1 = require("dotenv");
// `bot/../.env` = raiz do monorepo (variáveis compartilhadas com o site).
(0, dotenv_1.config)({ path: (0, node_path_1.resolve)(__dirname, "../../.env") });
// `bot/.env` local, se existir (não sobrescreve o que já veio da raiz).
(0, dotenv_1.config)();
//# sourceMappingURL=env.js.map