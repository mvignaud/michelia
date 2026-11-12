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

## Facturation B2B (PR 4a)
- Migration `20261111180000_michel_pro_facturation.sql` : `pro_facturation` (raison sociale, SIRET, TVA, adresse, e-mail), `pro_acceptations` (journal des CGV acceptées, jamais modifié).
- `app/pro/cgv.html` : CGV Pro (brouillon à faire relire par un juriste ou le comptable avant promotion). Version courante `2026-11-11`, à changer dans `espace.js` (`CGV_VERSION`) quand le texte change.
- Prix 5 € HT ; TVA 20 % sauf autoliquidation (UE, numéro valide, vérification VIES prévue en 4b).

## Pas encore
Abonnement 5 € et recharges, PDF/Word, plugin WordPress, canaux (Messenger, WhatsApp), appli mobile pro.

## Abonnement (étape 2, carte)

Le moteur d'abonnement de MichelIA+ sert aussi Michel Pro (`abonnements.produit = 'michel_pro'`, `pro_client_id`).
- Prix : `app_config.michel_pro_prix` (`{"mois": 600}` = 6,00 € TTC, soit 5 € HT). Ouverture : `pro_paiement_actif` (sinon, seulement les essais Stancer de test et les admins).
- Souscription : fonction `michelia-plus`, action `pro_souscrire` (client + carte + captcha). Elle exige les informations de facturation remplies et les CGV en vigueur acceptées. Résiliation : `pro_resilier`.
- Renouvellements : Michel prélève lui-même la carte enregistrée (cron `michelia-plus-echeances`, comme MichelIA+ avant E-KO).
- Messages : `pro_abonnement_requis = 'true'` réserve les 1000 messages inclus aux clients dont l'abonnement est actif (`pro_abonnement_actif`).
- Pas encore : factures E-KO B2B (tiers ENTREPRISE, TVA et autoliquidation gérées par E-KO), SEPA, recharges de messages.

## Factures E-KO (étape 3)

Les passes E-KO (`synchroniserEko`) tournent pour chaque produit, avec leurs propres réglages : `michel_pro_eko_actif` (coupé par défaut), `michel_pro_eko_depuis`, `michel_pro_eko_plans` (`{"mois": "PLAN-MICHELPRO-MOIS"}`). Le plan est à créer dans E-KO (prix TTC 6,00 €, compte 706000, aucun e-mail au client).
- Le tiers E-KO est une `ENTREPRISE` (raison sociale, SIRET + SIREN, n° de TVA intracom, adresse, `assujetti_tva`) ; la TVA des factures (20 % ou autoliquidation) est déterminée par E-KO : Michel ne force aucun taux.
- Une fois l'abonnement dans E-KO, c'est E-KO qui facture et prélève ; Michel suit ses webhooks (même `eko-webhook`).
- Les alertes e-mail restent celles de MichelIA+ (triggers limités par `produit`).

## Recharges de messages (étape 4)

- Réglage `michel_pro_recharge` : `{"messages": 1000, "prix_cents": 240}` (2,40 € TTC = 2 € HT). Table `pro_recharges`.
- Action `pro_recharger` de `michelia-plus` : paiement à l'initiative du marchand sur la carte enregistrée de l'abonnement (sans 3D Secure), réservé aux abonnements `actif` payés par carte ; une recharge à la fois, 5 par jour au plus. `confirmerRecharge` relit le paiement chez Stancer, vérifie le montant puis crédite les messages (`pro_crediter_recharge`, une seule fois). Le cron relit les recharges restées en cours.
- Les messages de recharge ne servent qu'après les 1000 messages inclus du mois.
- Pas encore : la facture E-KO de chaque recharge (la TVA B2B demande de laisser E-KO la déterminer ; à tester).

## Facture des recharges (étape 5) et France seulement

- Chaque recharge payée est facturée dans E-KO (facture émise puis réglée par le paiement Stancer, TVA 20 %, compte 706000) par la passe E-KO de Michel Pro, sur le tiers de l'abonnement. Colonnes `pro_recharges.eko_*` ; actif seulement avec `michel_pro_eko_actif`.
- L'abonnement est refusé aux entreprises dont le pays de facturation n'est pas `FR` : les prix sont TTC à 20 %, et l'autoliquidation (TTC = HT) fausserait le montant prélevé. À lever quand E-KO et Michel se seront mis d'accord sur le montant facturé aux entreprises de l'UE.

## Site public (étape 7)
- `app/scripts/pro-pages.mjs` génère au build (`npm run build:pro`) l'accueil vendeur, `/tarifs`, `/installer` et les guides WordPress, Wix, Shopify, Prestashop, plus `sitemap.xml` et `robots.txt`. En-tête, pied de page, canonical, aperçus de partage et données structurées (produit, offre, FAQ, fil d'Ariane) sont communs.
- Les prix sont dans la constante `PRIX` du script : les changer aussi dans `app_config.michel_pro_prix` (et la page d'accueil de michel.beer si besoin).
- On n'annonce que ce qui existe : sources = site, FAQ, textes (pas de PDF/Word, de plugin ni d'essai gratuit). Abonnement annoncé « entreprises établies en France ».
- `/espace`, `/chat` restent en noindex par en-tête (pas de Disallow, sinon le noindex n'est pas lu). Après mise en ligne : donner `https://pro.michel.beer/sitemap.xml` à la Search Console.
- Identité (12/11) : le site Pro reprend celle de michel.beer (palette crème, brique, ocre, olive, titres à empattements, boutons ronds, logo MichelIA + pastille « Pro »). Illustrations maison dans `app/pro/img/` (`hero.svg`, `site.svg`, dessinées avec la mascotte du logo) ; `michel.webp` et `adieu.webp` viennent des images de michel.beer. Thème clair seulement (plus de mode sombre).
