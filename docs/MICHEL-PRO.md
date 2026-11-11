# Michel Pro (pro.michel.beer)

Michel en chatbox sur les sites de professionnels. Plan validé par Mathieu le 11/11/2026.

## Pièces
- `supabase/migrations/20261111160000_michel_pro.sql` : tables `pro_*`, RLS, `pro_consommer`, `pro_chercher`.
- `supabase/functions/pro-chat` (sans JWT) : répond d'après les passages du client ; domaine du site parent, Turnstile, quota mensuel, plafond par visiteur.
- `supabase/functions/pro-sources` (JWT du pro) : FAQ, texte, lecture du site (sitemap), suppression.
- `app/pro/` : vitrine, espace (`espace.html/js`), chat en cadre (`chat.html`), `widget.js` (la bulle à coller).
- `app/scripts/pro.mjs` : `npm run build:pro` → `app/dist-pro`.

## Le cadre
Le script du client ouvre un cadre vers `pro.michel.beer/chat`. Le navigateur envoie donc NOTRE origine à `pro-chat` ; le site du client est annoncé dans `parent` (ancestorOrigins ou référent). Turnstile ne tourne que sur pro.michel.beer.

## Mise en ligne
1. Coller la migration (SQL Editor).
2. Déployer `pro-chat` et `pro-sources` (accord explicite de Mathieu).
3. Projet Cloudflare Pages `michelia-pro` : dépôt michelia, dossier racine `app`, commande `npm run build:pro`, sortie `dist-pro`, variables `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`, `EXPO_PUBLIC_TURNSTILE_SITE_KEY` (mêmes valeurs que `michelia`). Domaine `pro.michel.beer`.
4. Turnstile : ajouter l'hôte `pro.michel.beer` à la clé de site. Supabase Auth : ajouter `https://pro.michel.beer` aux URL de redirection.
5. Secret facultatif `PRO_FRAME_HOST` (défaut `pro.michel.beer`).

## Pas encore
Abonnement 5 € et recharges, PDF/Word, plugin WordPress, canaux (Messenger, WhatsApp), appli mobile pro.
