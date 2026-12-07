/**
 * Emojis personalizados do bot.
 *
 * Guardados como markdown (`<:nome:id>`) porque é exatamente o formato que o
 * Discord aceita em embeds, botões e mensagens. Use `emoji("ticket")` para
 * inserir no texto de um painel ou `emojiOr(key, "🎫")` para ter um unicode de
 * reserva caso o emoji seja removido do servidor.
 */

const RAW: Record<string, string> = {
  home: "<:50738home:1557033704776404992>",
  settings: "<:2297_spin_gear:1557045456079425659>",
  admin: "<:72943adminhexagon:1557045785915293807>",
  owner: "<:99758ownerhexagon:1557045834565156979>",
  staff: "<:344094staffbadgeorange:1557045870967521310>",
  member: "<:9061memberorange:1557045673852010558>",
  security: "<:7919security:1557045636451274812>",
  security_ok: "<:2879checksecurity:1557045475645853718>",
  security_warn: "<:2879securitywarning:1557045477533552681>",
  ticket: "<:139707ticket:1557045848242786314>",
  embed: "<:11987editor:1557045696509775872>",
  announcement: "<:6442announceorange:1557045595623915521>",
  product: "<:61500store:1557045771289759744>",
  promotion: "<:8173premium:1557045640977064026>",
  coupon: "<:463819giveaway:1557045895403540541>",
  partnership: "<:3738partner:1557045503903010836>",
  launch: "<:82683rocket:1557045808078000148>",
  license: "<:4830license:1557045546961731664>",
  voice: "<:9068voice:1557045676385501255>",
  logs: "<:8887auditlog:1557045667615080488>",
  welcome: "<:642384arrived:1557045930144964659>",
  channels: "<:1780channelbrowse:1557045434319376384>",
  channel_text: "<:6139channeltext:1557045584396030002>",
  channel_voice: "<:6322channelvoice:1557045591652044820>",
  roles: "<:7740giverole:1557045626968215592>",
  files: "<:3625file:1557045498097958993>",
  upload: "<:588023upload:1557045923312443442>",
  download: "<:1606download:1557045431765307582>",
  link: "<:3633link:1557045499498987622>",
  copy: "<:2009copytext:1557045451801497690>",
  edit: "<:984149edit:1557045998478565386>",
  save: "<:942969save:1557045992090505217>",
  delete: "<:64775trash:1557045779019862016>",
  confirm: "<:78303verifiedgreen:1557045796279423109>",
  cancel: "<:5639x:1557045560559542443>",
  warning: "<:525029warning:1557045907680137338>",
  error: "<:4934error:1557045553907376219>",
  success: "<:1955positive:1557045445329420381>",
  back: "<:755819back:1557045964194185308>",
  next: "<:8908ttsrightarrow:1557045670941032639>",
  add: "<:4173ttsaddgreen:1557045529974808628>",
  remove: "<:4173ttsremovered:1557045531296014446>",
  search: "<:955026animatedsearchlm:1557045994884178061>",
  refresh: "<:8558ttsupdatewhite:1557045656932323418>",
  status: "<:159919signal:1557045852948926595>",
  api: "<:3663syntax:1557045502065905684>",
  database: "<:903620database:1557045983127408770>",
  notification: "<:4706notification:1557045544621318347>",
  social: "<:2579instagramlogo:1557045460399820903>",
  instagram: "<:5890instagramlogo:1557045570139459635>",
  tiktok: "<:7036tiktoklogo:1557045608966135818>",
  twitter: "<:9676twitterlogo:1557045693338886286>",
  twitch: "<:5890twitchlogo:1557045572634943538>",
  github: "<:5003githublogo:1557045557132787872>",
  pix: "<:86864pix:1557045813031735366>",
  shop: "<:435031shoppingcart:1557033685268570132>",
  events: "<:2373events:1557045459107709099>",
  giveaway: "<:2799giveaways:1557045472957440091>",
  profile: "<:2663profile:1557045465239789578>",
  bot: "<:8372botorange:1557045649491493006>",
  management: "<:8180managementorange:1557045643908882572>",
  content: "<:7634image:1557045624866603109>",
  appearance: "<:1193art:1557045425347891262>",
  images: "<:7634image:1557045624866603109>",
  button: "<:8372wand:1557045650963701840>",
  clear: "<:66130remove:1557045780576084069>",
  templates: "<:99890bookmark:1557045836662185994>",
  send: "<:8908ttsrightarrow:1557045670941032639>",
  new: "<:4173ttsaddgreen:1557045529974808628>",
  close: "<:5639x:1557045560559542443>",
  suspend: "<:6245disactiv:1557045586228678787>",
  activate: "<:8373activ:1557045652238639114>",
  reset: "<:8558ttsupdatewhite:1557045656932323418>",
  revoke: "<:19715deleteforever:1557045703853998131>",
  disconnect: "<:6245disactiv:1557045586228678787>",
  embed_content: "<:1040ttsmessage:1557045415851986954>",
  server: "<:815632servereditor:1557045975925661767>",
  signal: "<:159919signal:1557045852948926595>",
};

/**
 * Apelidos semânticos usados no código (botões, títulos, status).
 * Todos apontam para um emoji personalizado já registrado acima.
 */
const ALIASES: Record<string, string> = {
  forbidden: "security_warn",
  lock: "security",
  money: "pix",
  wash: "refresh",
  target: "status",
  trophy: "promotion",
  medal1: "owner",
  medal2: "staff",
  medal3: "member",
  play: "activate",
  dotRed: "error",
  dotGreen: "security_ok",
  dotYellow: "warning",
  dotGrey: "suspend",
  door: "disconnect",
  list: "files",
  stats: "status",
  photo: "images",
  folder: "channels",
  gear: "settings",
  msg: "embed_content",
  eye: "search",
  calendar: "events",
  skull: "error",
  radio: "signal",
  calc: "api",
};

/** Markdown do emoji ("" quando a chave não existe). */
export function emoji(key: string): string {
  return RAW[key] ?? RAW[ALIASES[key] ?? ""] ?? "";
}

/** Markdown do emoji com um unicode de reserva. */
export function emojiOr(key: string, fallback: string): string {
  return emoji(key) || fallback;
}

/** Ícone de cada módulo do painel. */
export const PANEL_EMOJI_KEYS: Record<string, string> = {
  TICKETS: "ticket",
  SET: "member",
  FARM: "product",
  PONTO: "logs",
  ENCOMENDAS: "shop",
};

/** Chaves disponíveis (útil para validar o que veio do banco). */
export function hasEmoji(key: string): boolean {
  return key in RAW || key in ALIASES;
}
