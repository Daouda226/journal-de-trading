#!/bin/bash
# Crée la clé de signature de l'APK, hors du dépôt. À lancer une seule fois : bash android/creer-cle.sh
set -euo pipefail
D="$HOME/journal-cle-android"
[ -e "$D/cle.p12" ] && { echo "La clé existe déjà dans $D. Rien n'a été modifié."; exit 1; }
umask 077; mkdir -p "$D"; cd "$D"
openssl rand -hex 24 | tr -d '\n' > mot-de-passe.txt
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 10000 -subj "/CN=Journal de trading" -keyout prive.pem -out cert.pem 2>/dev/null
openssl pkcs12 -export -inkey prive.pem -in cert.pem -name journal -passout file:mot-de-passe.txt -out cle.p12
openssl x509 -in cert.pem -noout -fingerprint -sha256 | sed 's/.*=//' | tr -d '\n' > empreinte.txt
openssl base64 -A -in cle.p12 > cle-base64.txt
rm prive.pem
echo "Clé créée dans $D. Gardez une copie de ce dossier et ne le partagez pas."
echo
echo "GitHub, secret CLE_ANDROID       : contenu de cle-base64.txt"
echo "GitHub, secret MOT_DE_PASSE_CLE  : contenu de mot-de-passe.txt"
echo "Cloudflare, secret EMPREINTE_APK : $(cat empreinte.txt)"
