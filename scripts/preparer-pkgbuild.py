"""Prepare le repertoire de construction du paquet Arch a partir du gabarit versionne.

Transcrit de bzhzion/oyant-desktop (scripts/preparer-pkgbuild.py), seul le produit
change. `packaging/pacman/hublot-bin/PKGBUILD` porte `_pkgver=0.0.0`. Ce script en
depose une copie dans le repertoire de construction avec la version du tag, a cote du
binaire que `makepkg` trouvera sous son nom exact.

⚠️ **Les URL de `source` ne sont jamais telechargees** : le binaire est extrait du
`.deb` de la release par l'appelant (pas d'asset brut), et c'est la raison pour
laquelle `sha256sums` vaut `SKIP`.

Pas d'icone : le propre .deb de hublot n'en installe pas non plus.

⛔ **Le remplacement echoue bruyamment si son point d'ancrage a disparu.**

Usage :
  python scripts/preparer-pkgbuild.py --version 0.1.0 --binaire extrait/hublot \
      --destination pacman-build
"""

import argparse
import re
import shutil
import sys
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent
GABARIT = RACINE / "packaging" / "pacman" / "hublot-bin" / "PKGBUILD"
ANCRE = re.compile(r"^_pkgver=.*$", re.MULTILINE)


def main() -> int:
    analyseur = argparse.ArgumentParser(description=__doc__)
    analyseur.add_argument("--version", required=True, help="version sans le v initial")
    analyseur.add_argument("--binaire", required=True, type=Path)
    analyseur.add_argument("--destination", required=True, type=Path)
    options = analyseur.parse_args()

    for chemin in (GABARIT, options.binaire):
        if not chemin.is_file():
            print(f"erreur : {chemin} est introuvable", file=sys.stderr)
            return 1

    if options.version.startswith("v"):
        print("erreur : --version s'attend a 0.1.0 et pas a v0.1.0", file=sys.stderr)
        return 1

    texte = GABARIT.read_text(encoding="utf-8")
    remplace, nombre = ANCRE.subn(f"_pkgver={options.version}", texte)
    if nombre != 1:
        print(
            f"erreur : {nombre} ligne '_pkgver=' dans le gabarit, il en faut exactement une",
            file=sys.stderr,
        )
        return 1

    options.destination.mkdir(parents=True, exist_ok=True)
    (options.destination / "PKGBUILD").write_text(
        remplace.replace("\r\n", "\n"), encoding="utf-8", newline=""
    )
    shutil.copyfile(options.binaire, options.destination / "hublot")

    print(f"PKGBUILD prepare en {options.version} dans {options.destination}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
