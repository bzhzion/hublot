// Validation partagee entre le broker et le CLI. Le label choisi par
// l'appelant finit dans un nom de fichier (screenshot) et comme cle de map ;
// sans restriction de charset, un label comme "../../../../Windows/whatever"
// permet une ecriture hors du dossier de captures prevu (path traversal).
const LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export function isValidLabel(label: unknown): label is string {
  return typeof label === 'string' && LABEL_PATTERN.test(label);
}

// `fill` (commande reservee au protocole, utilisee par Clavaire) : la valeur
// ne se saisit que si la page ou le cadre vise est EXACTEMENT a l'origine
// attendue. L'origine attendue doit etre une origine https nue (ni chemin, ni
// requete) : une sous-chaine ou un prefixe d'URL laisserait passer
// `https://site.example.evil.test`.
export function origineAttendueValide(origine: unknown): origine is string {
  if (typeof origine !== 'string') return false;
  try {
    const u = new URL(origine);
    return u.protocol === 'https:' && u.origin === origine;
  } catch {
    return false;
  }
}

export function aLOrigine(url: string, origine: string): boolean {
  try {
    return new URL(url).origin === origine;
  } catch {
    return false;
  }
}

// L'erreur de Playwright recopie l'appel, texte saisi compris (`fill("...")`,
// dans le journal d'appel). `fill` ne la renvoie jamais telle quelle : seule la
// premiere ligne (« locator.fill: Timeout 30000ms exceeded. ») est gardee, et
// toute occurrence du texte, brute ou echappee en JSON, est remplacee.
export function erreurSansTexte(message: string, texte: string): string {
  let m = message.split(/\r?\n/)[0] ?? '';
  if (texte.length > 0) {
    for (const forme of new Set([texte, JSON.stringify(texte).slice(1, -1)])) {
      if (forme.length > 0) m = m.split(forme).join('[texte masque]');
    }
  }
  return m.slice(0, 300);
}
