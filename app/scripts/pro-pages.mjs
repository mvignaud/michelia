// Pages publiques de Michel Pro (pro.michel.beer) : accueil vendeur, tarifs, installation par plateforme,
// plan du site. Générées au build (npm run build:pro) pour que l'en-tête, le pied de page, les balises de
// référencement et les données structurées restent identiques partout.
// Règle : on ne promet que ce que Michel Pro fait aujourd'hui (pas de PDF/Word, de plugin, d'essai gratuit
// ni d'avis inventés). Les prix viennent de PRIX ci-dessous : les changer ici ET dans app_config (michel_pro_prix).
import fs from 'node:fs';
import path from 'node:path';

const SITE = 'https://pro.michel.beer';
const IMAGE = 'https://michel.beer/partage.png';
const PRIX = { ht: '5', ttc: '6,00', recharge_ht: '2', recharge_ttc: '2,40', messages: '1000' };

const echapper = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const json = (d) => `<script type="application/ld+json">${JSON.stringify(d).replace(/</g, '\\u003c')}</script>`;

const FAQ_GENERALE = [
  ['Que sait Michel Pro ?', "Il répond d'après ce que vous lui donnez : la lecture de votre site, votre FAQ et vos textes. Quand il ne sait pas, il le dit et renvoie vos visiteurs vers vous. Il ne s'engage jamais à votre place (prix, délais, promesses)."],
  ['Faut-il savoir programmer ?', "Non. Vous collez une ligne de code sur votre site, comme pour un compteur de visites. Nous détaillons les étapes pour WordPress, Wix, Shopify et Prestashop, ou pour un simple site HTML."],
  ['Michel Pro est-il une vraie personne ?', "Non, c'est une intelligence artificielle, et les visiteurs sont prévenus. Ses réponses viennent de vos contenus et peuvent comporter des erreurs : c'est pourquoi il renvoie vers vous dès qu'il hésite."],
  ["Que se passe-t-il quand mes 1000 messages sont utilisés ?", `Vous pouvez racheter ${PRIX.messages} messages pour ${PRIX.recharge_ht} € HT (${PRIX.recharge_ttc} € TTC), en un clic depuis votre espace, avec la carte de votre abonnement.`],
  ["Puis-je arrêter quand je veux ?", "Oui, sans engagement. Vous résiliez en un clic depuis votre espace, et l'assistant reste actif jusqu'à la fin de la période déjà payée."],
];

const FAQ_TARIFS = [
  ['Pourquoi 5 € HT et 6,00 € TTC ?', `Le prix est de ${PRIX.ht} € hors taxes par mois. Avec la TVA à 20 %, cela fait ${PRIX.ttc} € TTC. Une facture à votre nom vous est envoyée à chaque paiement.`],
  ['Comment payer ?', "Par carte bancaire (validée par votre banque, 3D Secure) ou par prélèvement SEPA, avec un mandat signé par code SMS. Aucun numéro de carte ni IBAN n'est conservé par Michel Pro : ils restent chez le prestataire de paiement."],
  ["Qui peut s'abonner ?", "Michel Pro est réservé aux professionnels. Pour l'instant, l'abonnement est ouvert aux entreprises établies en France. Les entreprises européennes viendront ensuite."],
  ["Que comprennent les 1000 messages ?", "Un message est une question posée par un visiteur de votre site. Le compteur se remet à zéro chaque mois. Il est visible dans votre espace."],
  ["Où voir les conditions ?", "Les conditions générales de vente (avec l'accord de sous-traitance des données) sont consultables avant de vous abonner."],
];

const PLATEFORMES = {
  wordpress: {
    nom: 'WordPress',
    intro: "Le plus simple est une extension d'insertion de code : vous collez la ligne une fois, et elle s'ajoute au pied de toutes vos pages.",
    etapes: [
      "Dans votre espace Michel Pro, copiez la ligne de code et vérifiez que le domaine de votre site y est bien indiqué.",
      "Sur WordPress, ouvrez Extensions, Ajouter, et installez une extension d'insertion de code dans l'en-tête et le pied de page (par exemple WPCode).",
      "Ouvrez l'extension, créez un extrait ou un bloc « pied de page » (footer), collez la ligne de code, puis activez-le sur tout le site.",
      "Ouvrez votre site dans un autre onglet : la bulle de discussion apparaît en bas à droite.",
    ],
    note: "Sans extension, vous pouvez coller la ligne dans le fichier footer.php de votre thème enfant, juste avant la balise de fin de page. Évitez de modifier un thème qui n'est pas un thème enfant : une mise à jour effacerait votre ajout.",
  },
  wix: {
    nom: 'Wix',
    intro: "Wix propose un emplacement pour le code personnalisé. Il est réservé aux sites Wix reliés à un nom de domaine (offre payante de Wix).",
    etapes: [
      "Dans votre espace Michel Pro, copiez la ligne de code et vérifiez que le domaine de votre site y est bien indiqué.",
      "Dans Wix, ouvrez Paramètres, puis Code personnalisé (Custom code), et choisissez « Ajouter un code personnalisé ».",
      "Collez la ligne de code, donnez-lui un nom, appliquez-la à toutes les pages et placez-la à la fin de la page (Body, fin).",
      "Enregistrez, publiez votre site, puis rechargez-le : la bulle apparaît en bas à droite.",
    ],
    note: "Le code personnalisé ne s'affiche pas dans l'éditeur Wix, seulement sur le site publié.",
  },
  shopify: {
    nom: 'Shopify',
    intro: "Sur Shopify, la ligne de code se colle dans le fichier principal de votre thème, une seule fois pour toute la boutique.",
    etapes: [
      "Dans votre espace Michel Pro, copiez la ligne de code et vérifiez que le domaine de votre boutique y est bien indiqué (votre domaine, pas seulement l'adresse myshopify).",
      "Dans Shopify, ouvrez Boutique en ligne, Thèmes, puis le menu « … » de votre thème et « Modifier le code ».",
      "Ouvrez le fichier layout/theme.liquid et collez la ligne de code juste avant la balise de fin </body>.",
      "Enregistrez et ouvrez votre boutique : la bulle apparaît en bas à droite.",
    ],
    note: "Faites une copie du thème avant de le modifier. Si vous changez de thème plus tard, il faudra recoller la ligne.",
  },
  prestashop: {
    nom: 'Prestashop',
    intro: "Sur Prestashop, deux façons de faire : un module d'ajout de code personnalisé, ou le fichier de pied de page de votre thème.",
    etapes: [
      "Dans votre espace Michel Pro, copiez la ligne de code et vérifiez que le domaine de votre boutique y est bien indiqué.",
      "Avec un module d'ajout de code personnalisé (HTML ou JavaScript en pied de page), collez la ligne dans le bloc de pied de page.",
      "Sans module, ajoutez la ligne dans le fichier footer.tpl de votre thème (dossier templates/_partials), juste avant la fin du fichier, de préférence dans un thème enfant.",
      "Videz le cache de Prestashop, puis ouvrez votre boutique : la bulle apparaît en bas à droite.",
    ],
    note: "Prestashop met ses pages en cache : si la bulle n'apparaît pas tout de suite, videz le cache dans les paramètres avancés (Performances).",
  },
};

function entete({ chemin, titre, description, donnees = [] }) {
  const url = `${SITE}${chemin === '/' ? '' : chemin}` || SITE;
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${echapper(titre)}</title>
<meta name="description" content="${echapper(description)}">
<link rel="canonical" href="${chemin === '/' ? SITE + '/' : url}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Michel Pro">
<meta property="og:locale" content="fr_FR">
<meta property="og:url" content="${chemin === '/' ? SITE + '/' : url}">
<meta property="og:title" content="${echapper(titre)}">
<meta property="og:description" content="${echapper(description)}">
<meta property="og:image" content="${IMAGE}">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/pro.css">
${donnees.map(json).join('\n')}
</head><body>
<header class="haut"><nav aria-label="Navigation principale">
<a class="marque" href="/">Michel Pro</a>
<a href="/tarifs">Tarifs</a><a href="/installer">Installer</a><a class="btn-nav" href="/espace">Mon espace</a>
</nav></header>
<main>
`;
}

const pied = `
</main>
<footer class="bas"><p>Michel Pro est une IA : ses réponses sont tirées de vos contenus et peuvent comporter des erreurs.</p>
<p><a href="/cgv">CGV Pro</a> · <a href="https://michel.beer/confidentialite">Confidentialité</a> · <a href="https://michel.beer/mentions-legales">Mentions légales</a> · Un service GOLDEN PRINT, Manciet (Gers)</p></footer>
</body></html>
`;

const faqHtml = (faq) => '<div class="faq">' + faq.map(([q, r]) => `<details><summary>${echapper(q)}</summary><p>${echapper(r)}</p></details>`).join('') + '</div>';
const faqLd = (faq) => ({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq.map(([q, r]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: r } })) });
const fil = (...liens) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: liens.map(([nom, chemin], i) => ({ '@type': 'ListItem', position: i + 1, name: nom, item: SITE + chemin })) });
const editeur = { '@type': 'Organization', name: 'GOLDEN PRINT', url: 'https://michel.beer', address: { '@type': 'PostalAddress', streetAddress: '14 route d\'Espas', postalCode: '32370', addressLocality: 'Manciet', addressCountry: 'FR' } };
const produit = {
  '@context': 'https://schema.org', '@type': 'SoftwareApplication', name: 'Michel Pro', applicationCategory: 'BusinessApplication', operatingSystem: 'Web',
  description: "Un assistant conversationnel pour le site d'une entreprise : il répond aux visiteurs d'après le site, la FAQ et les textes du professionnel.",
  url: SITE + '/', publisher: editeur,
  offers: { '@type': 'Offer', price: PRIX.ht, priceCurrency: 'EUR', url: SITE + '/tarifs', availability: 'https://schema.org/InStock',
    priceSpecification: { '@type': 'UnitPriceSpecification', price: PRIX.ht, priceCurrency: 'EUR', valueAddedTaxIncluded: false, billingDuration: 1, unitCode: 'MON' } },
};

function accueil() {
  return entete({
    chemin: '/',
    titre: "Michel Pro : un assistant IA pour le site de votre entreprise",
    description: `Une bulle de discussion à coller sur votre site : elle répond à vos clients jour et nuit d'après votre site et votre FAQ. ${PRIX.ht} € HT par mois, ${PRIX.messages} messages inclus, sans engagement.`,
    donnees: [produit, faqLd(FAQ_GENERALE)],
  }) + `<section class="hero">
<p class="mut">pro.michel.beer</p>
<h1>Un assistant pour le site de votre entreprise</h1>
<p class="chapo">Une petite bulle de discussion à coller sur votre site. Elle répond à vos clients, jour et nuit, d'après <strong>votre</strong> site et votre FAQ. Quand elle ne sait pas, elle le dit et renvoie vers vous.</p>
<p><a class="btn" href="/espace">Créer mon espace</a> <a class="btn sec" href="/tarifs">Voir le tarif</a></p>
<p class="mut">${PRIX.ht} € HT par mois (${PRIX.ttc} € TTC), ${PRIX.messages} messages inclus, sans engagement.</p>
</section>

<h2>Pour qui ?</h2>
<div class="grille">
<div class="card"><h3>Boutiques en ligne</h3><p>Livraison, retours, tailles, délais : les questions qui reviennent toute la journée trouvent leur réponse sans vous.</p></div>
<div class="card"><h3>Artisans et commerçants</h3><p>Horaires, devis, zone d'intervention, prise de contact : vos clients obtiennent une réponse même quand vous êtes sur un chantier.</p></div>
<div class="card"><h3>Restaurants et hébergements</h3><p>Carte, réservations, accès, animaux acceptés : l'information est toujours à jour, d'après ce que vous publiez.</p></div>
<div class="card"><h3>Associations et services</h3><p>Adhésion, calendrier, démarches : moins de messages répétitifs, plus de temps pour le reste.</p></div>
</div>

<h2>Comment ça marche</h2>
<ol class="etapes">
<li><strong>Créez votre espace</strong> et indiquez le domaine de votre site.</li>
<li><strong>Laissez Michel lire votre site</strong>, ajoutez votre FAQ et vos textes.</li>
<li><strong>Collez une ligne de code</strong> sur votre site : <a href="/installer/wordpress">WordPress</a>, <a href="/installer/wix">Wix</a>, <a href="/installer/shopify">Shopify</a>, <a href="/installer/prestashop">Prestashop</a> ou un simple HTML.</li>
</ol>

<h2>Vous gardez la main</h2>
<div class="grille">
<div class="card"><h3>Ton à votre image</h3><p>Sobre et professionnel par défaut. Si cela vous ressemble, vous pouvez choisir celui de Michel, vieux Gersois bougon.</p></div>
<div class="card"><h3>Vos consignes</h3><p>Contact, domaines autorisés, consignes : tout se règle dans votre espace.</p></div>
<div class="card"><h3>Pas d'engagement à votre place</h3><p>Michel n'annonce ni prix ni délai que vous n'avez pas publiés. Dans le doute, il oriente vers vous.</p></div>
<div class="card"><h3>Consommation visible</h3><p>Vous suivez le nombre de messages du mois, et vous rachetez ${PRIX.messages} messages en un clic si besoin.</p></div>
</div>

<h2>Questions fréquentes</h2>
${faqHtml(FAQ_GENERALE)}
<p><a class="btn" href="/espace">Créer mon espace</a></p>
` + pied;
}

function tarifs() {
  return entete({
    chemin: '/tarifs',
    titre: `Tarif Michel Pro : ${PRIX.ht} € HT par mois, ${PRIX.messages} messages inclus`,
    description: `Michel Pro, l'assistant IA de votre site : ${PRIX.ht} € HT par mois (${PRIX.ttc} € TTC), ${PRIX.messages} messages inclus, recharge de ${PRIX.messages} messages à ${PRIX.recharge_ht} € HT, sans engagement.`,
    donnees: [produit, faqLd(FAQ_TARIFS), fil(['Michel Pro', '/'], ['Tarifs', '/tarifs'])],
  }) + `<p class="mut"><a href="/">Michel Pro</a> › Tarifs</p>
<h1>Un tarif simple</h1>
<div class="grille">
<div class="card prix"><h3>Abonnement</h3>
<p class="gros">${PRIX.ht} € HT <span class="mut">par mois</span></p>
<p class="mut">soit ${PRIX.ttc} € TTC</p>
<ul><li>${PRIX.messages} messages par mois</li><li>Lecture de votre site, de votre FAQ et de vos textes</li><li>Bulle à coller sur tout type de site</li><li>Espace de suivi et de réglages</li><li>Facture à chaque paiement</li><li>Sans engagement, résiliable en un clic</li></ul>
<p><a class="btn" href="/espace">Créer mon espace</a></p></div>
<div class="card prix"><h3>Recharge de messages</h3>
<p class="gros">${PRIX.recharge_ht} € HT <span class="mut">les ${PRIX.messages}</span></p>
<p class="mut">soit ${PRIX.recharge_ttc} € TTC</p>
<ul><li>${PRIX.messages} messages en plus, quand vous en avez besoin</li><li>En un clic depuis votre espace</li><li>Payée avec la carte de votre abonnement</li></ul></div>
</div>
<p class="mut">Prix hors taxes ; TVA à 20 %. Réservé aux professionnels. Abonnement ouvert, pour l'instant, aux entreprises établies en France. Paiement par carte (3D Secure) ou prélèvement SEPA.</p>
<h2>Questions sur le tarif</h2>
${faqHtml(FAQ_TARIFS)}
<p><a href="/cgv">Lire les conditions générales de vente</a></p>
` + pied;
}

function hub() {
  const liens = Object.entries(PLATEFORMES).map(([slug, p]) => `<li><a href="/installer/${slug}">Installer Michel Pro sur ${echapper(p.nom)}</a></li>`).join('');
  return entete({
    chemin: '/installer',
    titre: 'Installer Michel Pro sur votre site : WordPress, Wix, Shopify, Prestashop',
    description: "Ajoutez l'assistant Michel Pro à votre site en collant une ligne de code. Guides pas à pas pour WordPress, Wix, Shopify, Prestashop ou un site HTML.",
    donnees: [fil(['Michel Pro', '/'], ['Installer', '/installer'])],
  }) + `<p class="mut"><a href="/">Michel Pro</a> › Installer</p>
<h1>Installer Michel Pro sur votre site</h1>
<p>L'installation tient en une ligne de code, collée une seule fois. Votre espace Michel Pro vous la donne, avec votre clé de site.</p>
<ul class="liens">${liens}</ul>
<h2>Site HTML simple</h2>
<p>Collez la ligne de code dans vos pages, juste avant la balise de fin <code>&lt;/body&gt;</code>. Elle ressemble à ceci :</p>
<pre>&lt;script src="https://pro.michel.beer/widget.js" data-cle="VOTRE_CLE" async&gt;&lt;/script&gt;</pre>
<p>Votre clé de site est affichée dans votre espace. Pensez à y indiquer le domaine de votre site : l'assistant ne répond que sur les domaines autorisés.</p>
<p><a class="btn" href="/espace">Récupérer ma ligne de code</a></p>
` + pied;
}

function plateforme(slug) {
  const p = PLATEFORMES[slug];
  const titre = `Installer un assistant IA sur ${p.nom} avec Michel Pro`;
  return entete({
    chemin: `/installer/${slug}`,
    titre,
    description: `Comment ajouter la bulle de discussion Michel Pro à votre site ${p.nom} : quatre étapes, une ligne de code, sans programmer.`,
    donnees: [fil(['Michel Pro', '/'], ['Installer', '/installer'], [p.nom, `/installer/${slug}`])],
  }) + `<p class="mut"><a href="/">Michel Pro</a> › <a href="/installer">Installer</a> › ${echapper(p.nom)}</p>
<h1>${echapper(titre)}</h1>
<p>${echapper(p.intro)}</p>
<ol class="etapes">${p.etapes.map((e) => `<li>${echapper(e)}</li>`).join('')}</ol>
<div class="card"><p>${echapper(p.note)}</p></div>
<p>Un souci ? Vérifiez que le domaine de votre site est bien indiqué dans votre espace : sinon la bulle s'affiche mais ne répond pas.</p>
<p><a class="btn" href="/espace">Créer mon espace</a> <a class="btn sec" href="/tarifs">Voir le tarif</a></p>
` + pied;
}

export function construirePagesPro(dossier) {
  const ecrire = (rel, contenu) => {
    const f = path.join(dossier, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, contenu);
  };
  ecrire('index.html', accueil());
  ecrire('tarifs.html', tarifs());
  ecrire('installer.html', hub());
  for (const slug of Object.keys(PLATEFORMES)) ecrire(`installer/${slug}.html`, plateforme(slug));
  const chemins = ['/', '/tarifs', '/installer', ...Object.keys(PLATEFORMES).map((s) => `/installer/${s}`)];
  ecrire('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${chemins.map((c) => `<url><loc>${SITE}${c === '/' ? '/' : c}</loc></url>`).join('\n')}\n</urlset>\n`);
  ecrire('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
  return chemins;
}
