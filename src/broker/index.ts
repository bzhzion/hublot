// Process broker Hublot : lance un unique Chromium visible avec un profil
// persistant, et l'expose via un petit protocole IPC (JSON ligne par ligne
// sur socket TCP localhost) à n'importe quel nombre d'agents CLI.
//
// Ce fichier est le point d'entrée lancé en détaché par `hublot start`. Il
// n'est jamais censé être exécuté interactivement par un humain.

import * as fs from 'fs';
import * as net from 'net';
import * as path from 'path';
import { chromium, BrowserContext, Page, Frame, ConsoleMessage, Dialog, Request } from './playwrightCore.js';
import { BROKER_HOST, BROKER_PORT, PROFILE_DIR, TABS_FILE, TOKEN_FILE, REMOTE_CONFIG_FILE, screenshotsDir, HUBLOT_HOME } from '../shared/paths.js';
import { BrokerRequest, BrokerResponse, ConsoleLogEntry, FindMatch, NetworkLogEntry, TabInfo } from '../shared/types.js';
import { ensureAuthToken, isAuthorized } from './auth.js';
import { aLOrigine, erreurSansTexte, isValidLabel, origineAttendueValide } from '../shared/validate.js';
import { TITLE_PREFIX_SCRIPT } from './branding.js';
import { STEALTH_SCRIPT } from './stealth.js';
import { generateToken, readRemoteConfig, startRemoteWeb, stopRemoteWeb, writeRemoteConfig, RemoteConfig } from './remoteWeb.js';
import type { Server as HttpServer } from 'http';

const MAX_CONSOLE_ENTRIES = 500;
const MAX_NETWORK_ENTRIES = 500;
const MAX_FIND_MATCHES = 20;
// Une requete legitime (label/selector/texte/URL) ne depasse jamais quelques
// Ko ; ce plafond n'existe que pour qu'un client (bugue ou non authentifie)
// qui n'envoie jamais de saut de ligne ne fasse pas grossir le buffer du
// process sans limite (DoS memoire trivial sinon).
const MAX_LINE_BYTES = 1_048_576;
let authToken = '';
// Le serveur TCP se met a ecouter avant que le navigateur soit lance (voir
// runBroker) pour pouvoir echouer vite et proprement si un broker tourne
// deja (EADDRINUSE) sans d'abord gaspiller du temps a ouvrir un deuxieme
// Chromium sur le meme profil. Consequence : un ping peut reussir alors que
// `context` n'est pas encore pret. `ready` distingue les deux, et
// `hublot start` (cli/index.ts) attend explicitement ready=true avant de
// se declarer demarre, plutot que de se fier a un simple ping qui repondrait
// trop tot.
let ready = false;
let remoteWebServer: HttpServer | null = null;
let remoteWebConfig: RemoteConfig = { enabled: false, bind: '127.0.0.1:9871', token: null };

interface TabEntry {
  label: string;
  tabId: string;
  page: Page;
  consoleLogs: ConsoleLogEntry[];
  networkLog: NetworkLogEntry[];
  // Par defaut Playwright rejette (dismiss) tout dialogue JS (alert/confirm/
  // prompt) qui n'a pas d'ecouteur explicite - sans quoi une page qui ouvre
  // un dialogue bloquerait indefiniment (aucun humain pour cliquer OK).
  // "dialog" permet a un agent de choisir la politique pour cet onglet.
  dialogPolicy: { action: 'accept' | 'dismiss'; text?: string };
}

const tabs = new Map<string, TabEntry>();
let context: BrowserContext | null = null;
let tabCounter = 0;

function nextTabId(): string {
  tabCounter += 1;
  return `tab-${tabCounter}`;
}

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function persistTabs(): void {
  const data: TabInfo[] = [...tabs.values()].map((t) => ({
    label: t.label,
    tabId: t.tabId,
    url: safeUrl(t.page),
  }));
  try {
    ensureDir(HUBLOT_HOME);
    fs.writeFileSync(TABS_FILE, JSON.stringify(data, null, 2));
  } catch {
    // Persistance best-effort : une écriture ratée ne doit jamais faire tomber le broker.
  }
}

function safeOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return '(adresse illisible)';
  }
}

function safeUrl(page: Page): string {
  try {
    return page.url();
  } catch {
    return '';
  }
}

function attachPageListeners(entry: TabEntry): void {
  entry.page.on('console', (msg: ConsoleMessage) => {
    entry.consoleLogs.push({ type: msg.type(), text: msg.text(), timestamp: Date.now() });
    if (entry.consoleLogs.length > MAX_CONSOLE_ENTRIES) {
      entry.consoleLogs.splice(0, entry.consoleLogs.length - MAX_CONSOLE_ENTRIES);
    }
  });
  entry.page.on('requestfinished', (req: Request) => {
    void req.response().then((res) => {
      entry.networkLog.push({ method: req.method(), url: req.url(), status: res?.status() ?? null, timestamp: Date.now() });
      if (entry.networkLog.length > MAX_NETWORK_ENTRIES) {
        entry.networkLog.splice(0, entry.networkLog.length - MAX_NETWORK_ENTRIES);
      }
    });
  });
  entry.page.on('dialog', (dialog: Dialog) => {
    entry.consoleLogs.push({ type: `dialog:${dialog.type()}`, text: dialog.message(), timestamp: Date.now() });
    const policy = entry.dialogPolicy;
    if (policy.action === 'accept') {
      void dialog.accept(policy.text);
    } else {
      void dialog.dismiss();
    }
  });
  // ⚠️ Conséquence VOULUE, arbitrée le 2026-09-20 : `hublot stop` ferme le
  // contexte, donc déclenche cet écouteur pour chaque page, donc réécrit
  // `tabs.json` à vide. Ce n'est pas un défaut — « stop, c'est pour tout
  // fermer ». Ne pas le « corriger » en différant l'écriture ou en la
  // sautant pendant l'extinction : ça ferait revenir au démarrage suivant des
  // onglets qu'on avait explicitement demandé de fermer.
  //
  // `restorePersistedTabs` ne couvre donc que les arrêts NON VOULUS (plantage
  // de Chrome, crash du broker, redémarrage machine), là où ce chemin n'a pas
  // tourné. C'est un filet de récupération, pas une session qu'on reprend
  // d'un jour sur l'autre.
  entry.page.on('close', () => {
    if (tabs.get(entry.label) === entry) {
      tabs.delete(entry.label);
      persistTabs();
    }
  });
}

async function launchContext(): Promise<BrowserContext> {
  ensureDir(PROFILE_DIR);
  // headless: false est une exigence produit, pas une option : painteau doit
  // pouvoir cliquer/taper dans n'importe quel onglet à tout moment (ex.
  // mot de passe pendant qu'un agent travaille sur un autre onglet).
  const commonOptions = {
    headless: false,
    viewport: null,
    // Playwright injecte --enable-automation par défaut, ce qui affiche la
    // bannière "Chrome est contrôlé par un logiciel de test automatisé" et
    // positionne des signaux d'automatisation détectés par Cloudflare. On
    // l'exclut explicitement.
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      '--disable-blink-features=AutomationControlled',
    ],
  };
  // Ordre de repli : Chrome système (le plus courant) -> Edge système
  // (toujours présent sur Windows) -> Chromium téléchargé par Playwright
  // (nécessite `npx playwright install chromium`, voir README). Évite de
  // dépendre d'un téléchargement de binaire tant qu'un Chromium-based
  // existe déjà sur la machine.
  const channels: Array<'chrome' | 'msedge'> = ['chrome', 'msedge'];
  for (const channel of channels) {
    try {
      return await chromium.launchPersistentContext(PROFILE_DIR, { ...commonOptions, channel });
    } catch (err) {
      console.error(`[hublot] channel "${channel}" indisponible:`, (err as Error).message);
    }
  }
  console.error('[hublot] aucun Chrome/Edge système trouvé, tentative avec le Chromium Playwright (npx playwright install chromium si cet essai échoue aussi).');
  return chromium.launchPersistentContext(PROFILE_DIR, commonOptions);
}

async function restorePersistedTabs(ctx: BrowserContext): Promise<void> {
  if (!fs.existsSync(TABS_FILE)) return;
  let previous: TabInfo[] = [];
  try {
    previous = JSON.parse(fs.readFileSync(TABS_FILE, 'utf-8'));
  } catch {
    return;
  }
  for (const info of previous) {
    try {
      const page = await ctx.newPage();
      const entry: TabEntry = { label: info.label, tabId: info.tabId, page, consoleLogs: [], networkLog: [], dialogPolicy: { action: 'dismiss' } };
      attachPageListeners(entry);
      tabs.set(info.label, entry);
      if (info.url) {
        await page.goto(info.url, { waitUntil: 'domcontentloaded' }).catch(() => undefined);
      }
      const idNum = parseInt(info.tabId.replace('tab-', ''), 10);
      if (!Number.isNaN(idNum) && idNum > tabCounter) tabCounter = idNum;
    } catch {
      // Un onglet qui ne se restaure pas ne doit pas empêcher les autres/le démarrage.
    }
  }
  persistTabs();
}

async function getOrCreateTab(label: string): Promise<TabEntry> {
  const existing = tabs.get(label);
  if (existing) return existing;
  if (!context) throw new Error('contexte navigateur non initialisé');
  const page = await context.newPage();
  const entry: TabEntry = { label, tabId: nextTabId(), page, consoleLogs: [], networkLog: [], dialogPolicy: { action: 'dismiss' } };
  attachPageListeners(entry);
  tabs.set(label, entry);
  persistTabs();
  return entry;
}

function requireTab(label: string): TabEntry {
  const entry = tabs.get(label);
  if (!entry) throw new Error(`aucun onglet pour le label "${label}" (utiliser "hublot open --label ${label}" d'abord)`);
  return entry;
}

// Beaucoup de formulaires de connexion tiers (Apple ID, Stripe...) embarquent
// leur propre champ dans un <iframe> cross-origin (ex. aid-auth-widget sur
// appstoreconnect.apple.com) : un page.locator() classique ne voit jamais
// dedans, il faut cibler la Frame elle-meme. On matche par sous-chaine de son
// URL plutot que par selecteur CSS de l'element <iframe> : plus simple a
// deviner pour un agent qui vient de recevoir un screenshot, sans avoir a
// inspecter le DOM parent pour trouver le bon <iframe id="...">.
function resolveFrame(page: Page, frameUrlSubstring?: string): Page | Frame {
  if (!frameUrlSubstring) return page;
  const frame = page.frames().find((f) => f.url().includes(frameUrlSubstring));
  if (!frame) {
    const known = page.frames().map((f) => f.url()).join(', ');
    throw new Error(`aucune iframe dont l'URL contient "${frameUrlSubstring}" (frames connues : ${known || 'aucune'})`);
  }
  return frame;
}

// `locator.click()` de Playwright téléporte le curseur en un seul geste au
// centre exact de l'élément avant de cliquer : un mouvement de souris que
// personne ne produit, et un signal que les protections comportementales
// (Cloudflare Turnstile en particulier) lisent directement, indépendamment
// des signaux JS-level déjà masqués. On simule ici une trajectoire en
// plusieurs étapes vers un point légèrement excentré du centre, avec un
// temps de pause avant et pendant l'appui, façon mouvement humain.
async function humanClick(page: Page, target: Page | Frame, selector: string): Promise<void> {
  const locator = target.locator(selector);
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) {
    // Élément non mesurable (ex. display:contents) : repli sur le clic standard.
    await locator.click();
    return;
  }
  const jitterX = (Math.random() - 0.5) * Math.min(box.width * 0.3, 10);
  const jitterY = (Math.random() - 0.5) * Math.min(box.height * 0.3, 10);
  const targetX = box.x + box.width / 2 + jitterX;
  const targetY = box.y + box.height / 2 + jitterY;
  const startX = Math.max(0, targetX - 80 + Math.random() * 160);
  const startY = Math.max(0, targetY - 80 + Math.random() * 160);
  await page.mouse.move(startX, startY);
  await page.waitForTimeout(30 + Math.random() * 70);
  await page.mouse.move(targetX, targetY, { steps: 10 + Math.floor(Math.random() * 10) });
  await page.waitForTimeout(60 + Math.random() * 140);
  await page.mouse.down();
  await page.waitForTimeout(20 + Math.random() * 60);
  await page.mouse.up();
}

async function handle(req: BrokerRequest): Promise<BrokerResponse> {
  if ('label' in req && !isValidLabel(req.label)) {
    return { ok: false, error: 'label invalide : lettres/chiffres/tirets/underscores uniquement, 64 caracteres max, doit commencer par un caractere alphanumerique' };
  }
  switch (req.cmd) {
    case 'ping':
      return { ok: true, message: 'pong', ready };

    case 'status': {
      const list: TabInfo[] = [...tabs.values()].map((t) => ({ label: t.label, tabId: t.tabId, url: safeUrl(t.page) }));
      return { ok: true, tabs: list };
    }

    case 'open': {
      const alreadyOpen = tabs.has(req.label);
      const entry = await getOrCreateTab(req.label);
      await entry.page.bringToFront();
      if (req.url) {
        await entry.page.goto(req.url, { waitUntil: 'domcontentloaded' });
      }
      persistTabs();
      return { ok: true, message: alreadyOpen ? 'onglet réutilisé' : 'onglet créé', tabs: [{ label: entry.label, tabId: entry.tabId, url: safeUrl(entry.page) }] };
    }

    case 'navigate': {
      const entry = requireTab(req.label);
      await entry.page.goto(req.url, { waitUntil: 'domcontentloaded' });
      persistTabs();
      return { ok: true };
    }

    case 'back': {
      const entry = requireTab(req.label);
      await entry.page.goBack({ waitUntil: 'domcontentloaded' });
      persistTabs();
      return { ok: true };
    }

    case 'click': {
      const entry = requireTab(req.label);
      await humanClick(entry.page, resolveFrame(entry.page, req.frame), req.selector);
      return { ok: true };
    }

    case 'hover': {
      const entry = requireTab(req.label);
      await resolveFrame(entry.page, req.frame).locator(req.selector).hover();
      return { ok: true };
    }

    case 'type': {
      const entry = requireTab(req.label);
      await resolveFrame(entry.page, req.frame).locator(req.selector).fill(req.text);
      return { ok: true };
    }

    case 'capabilities':
      return { ok: true, capabilities: ['fill'] };

    case 'fill': {
      // Utilisee par Clavaire pour saisir un identifiant, un mot de passe ou
      // un code TOTP : l'origine est verifiee ici, au plus pres de la saisie,
      // et la valeur n'apparait dans aucune reponse ni aucun message.
      if (!origineAttendueValide(req.origin)) {
        return { ok: false, error: 'fill : origine attendue invalide (https://hote[:port], sans chemin)' };
      }
      if (typeof req.text !== 'string' || typeof req.selector !== 'string') {
        return { ok: false, error: 'fill : selector et text attendus' };
      }
      const entry = requireTab(req.label);
      const cible = resolveFrame(entry.page, req.frame);
      const avant = cible.url();
      if (!aLOrigine(avant, req.origin)) {
        return { ok: false, error: `fill : la cible est sur ${safeOrigin(avant)}, pas sur ${req.origin} ; rien n'a ete saisi` };
      }
      try {
        await cible.locator(req.selector).fill(req.text);
      } catch (e) {
        return { ok: false, error: `fill : ${erreurSansTexte((e as Error).message ?? String(e), req.text)}` };
      }
      const apres = cible.url();
      if (!aLOrigine(apres, req.origin)) {
        return { ok: false, error: `fill : la cible a change d'origine pendant la saisie (${safeOrigin(apres)})` };
      }
      return { ok: true };
    }

    case 'press': {
      const entry = requireTab(req.label);
      if (req.selector) {
        await resolveFrame(entry.page, req.frame).locator(req.selector).press(req.key);
      } else {
        await entry.page.keyboard.press(req.key);
      }
      return { ok: true };
    }

    case 'select': {
      const entry = requireTab(req.label);
      await resolveFrame(entry.page, req.frame).locator(req.selector).selectOption(req.value);
      return { ok: true };
    }

    case 'drag': {
      const entry = requireTab(req.label);
      const scope = resolveFrame(entry.page, req.frame);
      await scope.locator(req.source).dragTo(scope.locator(req.target));
      return { ok: true };
    }

    case 'upload': {
      const entry = requireTab(req.label);
      await resolveFrame(entry.page, req.frame).locator(req.selector).setInputFiles(req.files.split(',').map((f) => f.trim()));
      return { ok: true };
    }

    case 'dialog': {
      const entry = requireTab(req.label);
      entry.dialogPolicy = { action: req.action, text: req.text };
      return { ok: true, message: `politique de dialogue pour cet onglet : ${req.action}` };
    }

    case 'wait': {
      const entry = requireTab(req.label);
      const scope = resolveFrame(entry.page, req.frame);
      const timeout = req.timeoutMs ?? 30000;
      if (req.selector) {
        await scope.locator(req.selector).waitFor({ timeout });
      } else if (req.text) {
        await scope.getByText(req.text).first().waitFor({ timeout });
      } else {
        throw new Error('wait necessite --selector ou --text');
      }
      return { ok: true };
    }

    case 'find': {
      const entry = requireTab(req.label);
      const locator = resolveFrame(entry.page, req.frame).getByText(req.text, { exact: false });
      const count = Math.min(await locator.count(), MAX_FIND_MATCHES);
      const matches: FindMatch[] = [];
      for (let i = 0; i < count; i++) {
        const el = locator.nth(i);
        const tag = await el.evaluate((node: Element) => node.tagName.toLowerCase()).catch(() => '?');
        const text = (await el.innerText().catch(() => '')).slice(0, 200);
        matches.push({ tag, text });
      }
      return { ok: true, matches };
    }

    case 'evaluate': {
      const entry = requireTab(req.label);
      const result = await entry.page.evaluate(req.expression);
      return { ok: true, result: result === undefined ? 'undefined' : JSON.stringify(result) };
    }

    // DANGER volontaire, voir shared/types.ts : contrairement a "evaluate"
    // (JS dans le bac a sable de la page), ce code tourne dans le process
    // Node du broker lui-meme, avec le meme acces que le reste du code
    // (fs, child_process, l'objet BrowserContext complet...). Quiconque
    // detient le jeton d'auth peut donc executer du code arbitraire sous le
    // compte Windows du broker : c'est un choix assume pour un usage
    // personnel sur une machine deja de confiance, pas un oubli.
    case 'run_unsafe': {
      const entry = requireTab(req.label);
      // eslint-disable-next-line no-eval
      const fn = eval(`(${req.code})`) as (page: Page, ctx: BrowserContext | null) => unknown;
      const result = await fn(entry.page, context);
      return { ok: true, result: result === undefined ? 'undefined' : JSON.stringify(result) };
    }

    case 'resize': {
      const entry = requireTab(req.label);
      await entry.page.setViewportSize({ width: req.width, height: req.height });
      return { ok: true };
    }

    case 'extract': {
      const entry = requireTab(req.label);
      const scope = resolveFrame(entry.page, req.frame);
      const text = req.selector
        ? await scope.locator(req.selector).innerText()
        : req.frame
          ? await scope.locator('body').innerText()
          : await entry.page.evaluate(() => document.body.innerText);
      return { ok: true, text };
    }

    case 'snapshot': {
      const entry = requireTab(req.label);
      const text = await entry.page.locator('body').ariaSnapshot();
      return { ok: true, text };
    }

    case 'network': {
      const entry = requireTab(req.label);
      return { ok: true, requests: entry.networkLog };
    }

    case 'screenshot': {
      const entry = requireTab(req.label);
      const dir = screenshotsDir();
      ensureDir(dir);
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const filePath = path.join(dir, `${req.label}-${stamp}.png`);
      await entry.page.screenshot({ path: filePath });
      return { ok: true, path: filePath };
    }

    case 'console': {
      const entry = requireTab(req.label);
      return { ok: true, logs: entry.consoleLogs };
    }

    case 'close': {
      const entry = requireTab(req.label);
      await entry.page.close();
      tabs.delete(req.label);
      persistTabs();
      return { ok: true };
    }

    case 'web_on': {
      if (remoteWebServer) {
        return { ok: false, error: 'accès web distant déjà actif ("hublot web off" avant de relancer avec d\'autres options)' };
      }
      const token = req.noToken ? null : generateToken();
      remoteWebServer = startRemoteWeb(req.bind, token, {
        listTabs: () => [...tabs.values()].map((t) => ({ label: t.label, tabId: t.tabId, url: safeUrl(t.page) })),
        screenshotBuffer: (label) => requireTab(label).page.screenshot(),
      });
      remoteWebConfig = { enabled: true, bind: req.bind, token };
      writeRemoteConfig(REMOTE_CONFIG_FILE, remoteWebConfig);
      const url = token ? `http://${req.bind}/?token=${token}` : `http://${req.bind}/`;
      return {
        ok: true,
        message: token ? `accès actif : ${url}` : `accès actif SANS jeton (ouvert à qui joint cette adresse) : ${url}`,
        web: { enabled: true, bind: req.bind, hasToken: !!token },
      };
    }

    case 'web_off': {
      if (remoteWebServer) {
        await stopRemoteWeb(remoteWebServer);
        remoteWebServer = null;
      }
      remoteWebConfig = { ...remoteWebConfig, enabled: false, token: null };
      writeRemoteConfig(REMOTE_CONFIG_FILE, remoteWebConfig);
      return { ok: true, message: 'accès web distant désactivé' };
    }

    case 'web_status': {
      return {
        ok: true,
        web: { enabled: !!remoteWebServer, bind: remoteWebConfig.bind, hasToken: !!remoteWebConfig.token },
      };
    }

    case 'stop': {
      setTimeout(() => shutdown(0), 50);
      return { ok: true, message: 'arrêt en cours' };
    }

    default:
      // Jamais la requete entiere : elle porte le jeton, et peut porter une
      // valeur (un client qui envoie `fill` a un broker qui ne le connait pas).
      return { ok: false, error: `commande inconnue: ${JSON.stringify(String((req as { cmd?: unknown }).cmd).slice(0, 40))}` };
  }
}

function startServer(): net.Server {
  const server = net.createServer((socket) => {
    let buffer = '';
    // Le CLI ferme sa connexion dès qu'il a sa réponse ; un client qui
    // raccroche brutalement (ECONNRESET) ne doit jamais faire tomber le
    // broker entier, seulement cette connexion.
    socket.on('error', () => undefined);
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf-8');
      if (buffer.length > MAX_LINE_BYTES) {
        socket.destroy();
        return;
      }
      let idx: number;
      // Protocole ligne par ligne : une requête JSON par ligne, une réponse JSON par ligne.
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        void (async () => {
          let response: BrokerResponse;
          try {
            const req: BrokerRequest = JSON.parse(line);
            // Le port TCP loopback est joignable par tout compte Windows sur
            // cette machine, pas seulement celui qui a lance le broker : le
            // jeton est ce qui restreint reellement l'acces au meme
            // utilisateur (voir broker/auth.ts).
            if (!isAuthorized(req.token, authToken)) {
              response = { ok: false, error: 'unauthorized' };
            } else {
              response = await handle(req);
            }
          } catch (err) {
            response = { ok: false, error: (err as Error).message };
          }
          socket.write(JSON.stringify(response) + '\n');
        })();
      }
    });
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      // Idempotence : un broker tourne déjà, celui-ci s'efface sans erreur.
      console.error('[hublot] port déjà occupé, un broker tourne probablement déjà, arrêt.');
      process.exit(0);
    }
    console.error('[hublot] erreur serveur IPC:', err);
    process.exit(1);
  });

  server.listen(BROKER_PORT, BROKER_HOST);
  return server;
}

let shuttingDown = false;
async function shutdown(code: number): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    if (context) await context.close();
  } catch {
    // rien à faire de plus, on quitte quand même
  }
  process.exit(code);
}

// Exportée (plutôt qu'un simple `main()` local) pour pouvoir être appelée en
// process depuis le CLI : c'est le chemin utilisé par l'exécutable unique
// (SEA), qui ne peut pas spawn un fichier dist/broker/index.js séparé
// puisqu'il n'existe qu'en tant que blob embarqué dans le binaire. Voir la
// commande cachée "__broker" dans cli/index.ts.
export async function runBroker(): Promise<void> {
  ensureDir(HUBLOT_HOME);
  authToken = ensureAuthToken(TOKEN_FILE);
  const server = startServer();
  context = await launchContext();

  // Patches anti-détection JS (navigator.webdriver, window.chrome, etc.).
  // Posé avant le branding : les patches doivent être en place avant tout
  // code de page, le titre est cosmétique et peut venir après.
  await context.addInitScript(STEALTH_SCRIPT).catch(() => undefined);

  // Préfixe « ◉ Hublot — » sur le titre de chaque page. Posé sur le CONTEXTE
  // et non page par page : il s'applique donc aussi aux onglets créés plus
  // tard par les agents, sans qu'aucun appelant ait à y penser.
  await context.addInitScript(TITLE_PREFIX_SCRIPT).catch(() => undefined);

  // Onglet technique jamais exposé aux labels : sans lui, fermer le dernier
  // onglet d'un agent (`hublot close`) ferme la fenêtre du navigateur, donc
  // le contexte, donc le broker entier. Chrome/Edge quittent quand leur
  // dernière fenêtre se ferme, comportement natif qu'on ne peut pas désactiver
  // depuis Playwright.
  //
  // ⚠️ On RÉUTILISE la page que launchPersistentContext ouvre d'office plutôt
  // que d'en créer une : en créer une deuxième laissait deux onglets vides au
  // démarrage, donc le premier onglet d'agent arrivait en troisième position.
  const keepAlive = context.pages()[0] ?? (await context.newPage());
  await keepAlive.goto('about:blank').catch(() => undefined);

  await restorePersistedTabs(context);
  ready = true;

  // Redemarre l'acces web distant automatiquement s'il etait actif avant un
  // restart du broker (meme reglages persistes, meme jeton), plutot que de
  // forcer painteau a retaper "hublot web on" a chaque fois.
  remoteWebConfig = readRemoteConfig(REMOTE_CONFIG_FILE);
  if (remoteWebConfig.enabled) {
    remoteWebServer = startRemoteWeb(remoteWebConfig.bind, remoteWebConfig.token, {
      listTabs: () => [...tabs.values()].map((t) => ({ label: t.label, tabId: t.tabId, url: safeUrl(t.page) })),
      screenshotBuffer: (label) => requireTab(label).page.screenshot(),
    });
  }

  context.on('close', () => shutdown(0));
  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));

  server.on('close', () => shutdown(0));
}

// Point d'entrée classique : ce fichier compilé (dist/broker/index.js) est
// spawné directement par `node` dans la distribution npm-install habituelle
// (voir cli/index.ts, cas non-SEA). `require.main === module` garde cet
// auto-démarrage réservé à cet usage : quand ce module est simplement importé
// (empaqueté dans le bundle SEA de la commande "__broker"), rien ne doit se
// lancer tout seul au chargement.
if (require.main === module) {
  runBroker().catch((err) => {
    console.error('[hublot] échec au démarrage du broker:', err);
    process.exit(1);
  });
}
