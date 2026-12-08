// Validation partagee entre le broker et le CLI. Le label choisi par
// l'appelant finit dans un nom de fichier (screenshot) et comme cle de map ;
// sans restriction de charset, un label comme "../../../../Windows/whatever"
// permet une ecriture hors du dossier de captures prevu (path traversal).
const LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

export function isValidLabel(label: unknown): label is string {
  return typeof label === 'string' && LABEL_PATTERN.test(label);
}

// `remplir` (commande reservee au protocole, utilisee par Clavaire) : la valeur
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