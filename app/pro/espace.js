// Espace du professionnel : compte, réglages, sources de Michel et code à coller.
(async function () {
  var app = document.getElementById("app");
  var cfg = await fetch("/appli.json").then(function (r) { return r.json(); }).catch(function () { return null; });
  if (!cfg) { app.textContent = "Service indisponible."; return; }
  var sb = supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  var client = null;
  var CGV_VERSION = "2026-11-11";
  // SIRET : 14 chiffres, clé de Luhn (La Poste, 356 000 000 xxxxx, suit une autre règle).
  function siretOk(v) {
    if (!/^[0-9]{14}$/.test(v)) return false;
    if (v.indexOf("356000000") === 0) return true;
    var somme = 0;
    for (var i = 0; i < 14; i++) {
      var n = parseInt(v[13 - i], 10);
      if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
      somme += n;
    }
    return somme % 10 === 0;
  }

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") e.textContent = attrs[k];
      else if (k.indexOf("on") === 0) e[k] = attrs[k];
      else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function champ(label, input) { return el("div", {}, [el("label", { text: label }), input]); }
  function vider() { app.textContent = ""; }
  function domaine(v) {
    return v.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[\/?#:]/)[0];
  }

  var jetonCaptcha = "";
  var widgetsCaptcha = [];
  // Un jeton Turnstile ne sert qu'une fois : après chaque envoi (réussi ou non), on le jette et on relance la vérification.
  function renouveler() {
    jetonCaptcha = "";
    widgetsCaptcha.forEach(function (w) { try { turnstile.reset(w); } catch (e) { /* widget disparu */ } });
  }
  function captcha(zone) {
    if (!cfg.turnstileSiteKey) return;
    var rendre = function () {
      widgetsCaptcha.push(turnstile.render(zone, {
        sitekey: cfg.turnstileSiteKey,
        callback: function (t) { jetonCaptcha = t; },
        "expired-callback": function () { jetonCaptcha = ""; },
        "error-callback": function () { jetonCaptcha = ""; },
      }));
    };
    if (window.turnstile) return rendre();
    var s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.onload = rendre;
    document.head.appendChild(s);
  }

  function ecranConnexion() {
    vider();
    var msg = el("p", { class: "mut" });
    var mail = el("input", { type: "email", autocomplete: "email", required: "" });
    var mdp = el("input", { type: "password", autocomplete: "current-password", minlength: "8", required: "" });
    var zone = el("div", { id: "cap" });
    function envoyer(creer) {
      if (cfg.turnstileSiteKey && !jetonCaptcha) { msg.className = "mut"; msg.textContent = "Vérification anti-robot en cours, réessayez dans un instant."; return; }
      msg.className = "mut"; msg.textContent = "Un instant…";
      var opts = jetonCaptcha ? { captchaToken: jetonCaptcha } : {};
      var p = creer ? sb.auth.signUp({ email: mail.value, password: mdp.value, options: opts })
                    : sb.auth.signInWithPassword({ email: mail.value, password: mdp.value, options: opts });
      p.then(function (r) {
        renouveler();
        if (r.error) { msg.className = "err"; msg.textContent = r.error.message; return; }
        if (!r.data.session) { msg.textContent = "Vérifiez votre boîte mail pour confirmer votre adresse, puis connectez-vous."; return; }
        demarrer();
      });
    }
    app.appendChild(el("h1", { text: "Mon espace" }));
    app.appendChild(el("div", { class: "card" }, [
      champ("Adresse e-mail", mail), champ("Mot de passe (8 caractères au moins)", mdp), zone,
      el("div", { class: "row" }, [
        el("button", { text: "Me connecter", onclick: function () { envoyer(false); } }),
        el("button", { class: "sec", text: "Créer mon espace", onclick: function () { envoyer(true); } }),
      ]), msg,
    ]));
    captcha("#cap");
  }

  function ecranCreation(user) {
    vider();
    var nom = el("input", { maxlength: "120", placeholder: "Ma boutique" });
    var dom = el("input", { placeholder: "monsite.fr" });
    var msg = el("p", { class: "mut" });
    app.appendChild(el("h1", { text: "Bienvenue" }));
    app.appendChild(el("div", { class: "card" }, [
      champ("Nom de votre entreprise", nom), champ("Domaine de votre site", dom),
      el("div", { class: "row" }, [el("button", { text: "Créer mon espace", onclick: function () {
        var d = domaine(dom.value);
        if (!nom.value.trim() || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) { msg.className = "err"; msg.textContent = "Nom et domaine valides requis."; return; }
        sb.from("pro_clients").insert({ owner: user.id, nom: nom.value.trim(), domaines: [d] }).then(function (r) {
          if (r.error) { msg.className = "err"; msg.textContent = r.error.message; return; }
          charger(user);
        });
      } })]), msg,
    ]));
  }

  async function appeler(action, extra) {
    var s = (await sb.auth.getSession()).data.session;
    var r = await fetch(cfg.supabaseUrl + "/functions/v1/pro-sources", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: cfg.supabaseAnonKey, Authorization: "Bearer " + s.access_token },
      body: JSON.stringify(Object.assign({ client_id: client.id, action: action }, extra)),
    });
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.erreur || "Erreur " + r.status);
    return d;
  }

  // Appel de la fonction de paiement (michelia-plus, partagée avec MichelIA+) au nom de la personne connectée.
  async function payer(corps) {
    var s = (await sb.auth.getSession()).data.session;
    var r = await fetch(cfg.supabaseUrl + "/functions/v1/michelia-plus", {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: cfg.supabaseAnonKey, Authorization: "Bearer " + s.access_token },
      body: JSON.stringify(corps),
    });
    if (corps && corps.captcha) renouveler();
    var d = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(d.error || "Erreur " + r.status);
    return d;
  }

  async function tableau(user) {
    vider();
    var src = (await sb.from("pro_sources").select("id,type,titre,url").eq("client_id", client.id).order("created_at")).data || [];
    var fact = (await sb.from("pro_facturation").select("*").eq("client_id", client.id).maybeSingle()).data;
    var cgvOk = ((await sb.from("pro_acceptations").select("id").eq("client_id", client.id).eq("version", CGV_VERSION).limit(1)).data || []).length > 0;
    var abo = (await sb.rpc("mon_abonnement_pro", { p_client: client.id })).data;
    var msg = el("p", { class: "mut", "aria-live": "polite" });
    function ok(t) { msg.className = "ok"; msg.textContent = t; }
    // Le message général est en bas de page : on le ramène à l'écran quand c'est une erreur.
    function ko(e) { msg.className = "err"; msg.textContent = e.message || String(e); try { msg.scrollIntoView({ block: "center", behavior: "smooth" }); } catch (x) { /* ancien navigateur */ } }
    // m : message affiché près du bouton (sinon le message général).
    function lancer(bouton, fn, m) {
      var cible = m || msg;
      bouton.disabled = true; cible.className = "mut"; cible.textContent = "En cours…";
      fn().then(function () { return tableau(user); }).catch(function (e) { cible.className = "err"; cible.textContent = e.message || String(e); bouton.disabled = false; });
    }

    app.appendChild(el("h1", { text: client.nom }));
    app.appendChild(el("div", { class: "row" }, [
      el("button", { class: "sec", text: "Me déconnecter", onclick: function () { sb.auth.signOut().then(ecranConnexion); } })]));

    // Consommation
    var pct = Math.min(100, Math.round(client.messages_mois / Math.max(1, client.quota_mois) * 100));
    app.appendChild(el("div", { class: "card" }, [
      el("h3", { text: "Consommation du mois" }),
      el("div", { class: "bar" }, [el("i", { style: "width:" + pct + "%" })]),
      el("p", { class: "mut", text: client.messages_mois + " messages sur " + client.quota_mois + " inclus" + (client.recharge ? " + " + client.recharge + " en recharge" : "") }),
    ]));

    // Code à coller
    var code = '<script src="' + location.origin + '/widget.js" data-cle="' + client.cle_site + '" async></script>';
    app.appendChild(el("div", { class: "card" }, [
      el("h3", { text: "Code à coller sur votre site" }),
      el("p", { class: "mut", text: "Avant la balise </body> (ou dans la zone « code personnalisé » de WordPress, Wix, Shopify, Prestashop)." }),
      el("pre", { text: code }),
      el("div", { class: "row" }, [el("button", { class: "sec", text: "Copier", onclick: function () { navigator.clipboard && navigator.clipboard.writeText(code).then(function () { ok("Copié."); }); } })]),
    ]));

    // Facturation (B2B) et CGV
    var f = fact || {};
    var fRaison = el("input", { value: f.raison_sociale || "", maxlength: "200" });
    var fForme = el("input", { value: f.forme || "", maxlength: "60", placeholder: "SAS, SARL, EI…" });
    var fSiret = el("input", { value: f.siret || "", inputmode: "numeric", maxlength: "30", placeholder: "14 chiffres en France" });
    var fTva = el("input", { value: f.tva || "", maxlength: "16", placeholder: "FR12345678901 (si vous en avez un)" });
    var fAdr = el("input", { value: f.adresse || "", maxlength: "300" });
    var fCp = el("input", { value: f.code_postal || "", maxlength: "12" });
    var fVille = el("input", { value: f.ville || "", maxlength: "120" });
    var fPays = el("input", { value: f.pays || "FR", maxlength: "2", placeholder: "FR" });
    var fMail = el("input", { type: "email", value: f.email_facturation || "", maxlength: "254" });
    var fCgv = el("input", { type: "checkbox" });
    if (cgvOk) fCgv.checked = true;
    var bf = el("button", { text: "Enregistrer la facturation" });
    var msgF = el("p", { class: "mut", "aria-live": "polite" });
    function koF(t) { msgF.className = "err"; msgF.textContent = t; }
    bf.onclick = function () {
      var siret = fSiret.value.replace(/\s/g, "");
      var tva = fTva.value.replace(/[\s.]/g, "").toUpperCase();
      var pays = fPays.value.trim().toUpperCase();
      if (fRaison.value.trim().length < 2) { koF("Raison sociale : à renseigner."); return; }
      if (fAdr.value.trim().length < 3) { koF("Adresse : à renseigner."); return; }
      if (fCp.value.trim().length < 2) { koF("Code postal : à renseigner."); return; }
      if (!fVille.value.trim()) { koF("Ville : à renseigner."); return; }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fMail.value.trim())) { koF("E-mail de facturation invalide."); return; }
      if (!/^[A-Z]{2}$/.test(pays)) { koF("Pays : code à deux lettres (FR)."); return; }
      if (tva && !/^[A-Z]{2}[0-9A-Z]{2,12}$/.test(tva)) { koF("Numéro de TVA invalide."); return; }
      // France : SIRET obligatoire. Ailleurs : identifiant libre et numéro de TVA obligatoire.
      if (pays === "FR" && !siretOk(siret)) { koF("SIRET invalide (14 chiffres)."); return; }
      if (pays !== "FR" && (!tva || siret.length > 30)) { koF("Hors France : numéro de TVA obligatoire (identifiant d'entreprise facultatif)."); return; }
      lancer(bf, async function () {
        var r = await sb.from("pro_facturation").upsert({
          client_id: client.id, raison_sociale: fRaison.value.trim(), forme: fForme.value.trim(), siret: siret, tva: tva,
          adresse: fAdr.value.trim(), code_postal: fCp.value.trim(), ville: fVille.value.trim(), pays: pays,
          email_facturation: fMail.value.trim(), maj: new Date().toISOString(),
        });
        if (r.error) throw r.error;
        if (fCgv.checked && !cgvOk) {
          var a = await sb.from("pro_acceptations").insert({ client_id: client.id, user_id: user.id, version: CGV_VERSION });
          if (a.error) throw a.error;
        }
      }, msgF);
    };
    app.appendChild(el("div", { class: "card" }, [
      el("h3", { text: "Facturation (professionnels)" }),
      el("p", { class: "mut", text: "Ces informations figureront sur vos factures. Elles sont obligatoires pour souscrire l'abonnement." }),
      champ("Raison sociale", fRaison), champ("Forme juridique", fForme), champ("SIRET (France) ou identifiant d'entreprise", fSiret), champ("N° de TVA intracommunautaire", fTva),
      champ("Adresse", fAdr), champ("Code postal", fCp), champ("Ville", fVille), champ("Pays (code à 2 lettres)", fPays), champ("E-mail de facturation", fMail),
      el("label", { style: "font-weight:400;display:flex;gap:8px;align-items:flex-start" }, [fCgv,
        el("span", {}, ["J'accepte les ", el("a", { href: "/cgv", target: "_blank", rel: "noopener", text: "conditions générales de vente Michel Pro" }), " (version " + CGV_VERSION + "), dont l'accord de sous-traitance des données."])]),
      el("p", { class: fact && cgvOk ? "ok" : "mut", text: fact && cgvOk ? "Facturation complète et CGV acceptées." : "À compléter avant de souscrire." }),
      el("div", { class: "row" }, [bf]), msgF,
    ]));

    // Abonnement (carte bancaire ; 5 € HT par mois, 6,00 € TTC)
    var cadre = el("div", { class: "card" }, [el("h3", { text: "Abonnement Michel Pro" })]);
    if (abo) {
      var fin = abo.fin_periode ? new Date(abo.fin_periode).toLocaleDateString("fr-FR") : "";
      cadre.appendChild(el("p", { class: "ok", text: abo.statut === "resilie"
        ? "Abonnement résilié : vos messages restent disponibles jusqu'au " + fin + "."
        : "Abonnement actif" + (abo.derniers_chiffres ? " (carte se terminant par " + abo.derniers_chiffres + ")" : "") + ". Prochain prélèvement le " + fin + "." }));
      if (abo.statut === "impaye") cadre.appendChild(el("p", { class: "err", text: "Le dernier prélèvement a échoué : Michel réessaie dans quelques jours." }));
      if (abo.statut === "actif" && abo.moyen === "carte") {
        var brech = el("button", { class: "sec", text: "Racheter 1000 messages : 2,40 € TTC" });
        brech.onclick = function () {
          if (!confirm("Acheter 1000 messages pour 2,40 € TTC (2 € HT) ? Ils seront prélevés sur la carte de l'abonnement.")) return;
          brech.disabled = true; msg.className = "mut"; msg.textContent = "Paiement en cours…";
          payer({ pro_recharger: client.id }).then(function (d) {
            if (d.etat === "paye") return tableau(user);
            msg.className = d.etat === "refuse" ? "err" : "mut";
            msg.textContent = d.etat === "refuse" ? "La carte a été refusée." : "Paiement en cours de confirmation : rechargez la page dans un instant.";
            brech.disabled = false;
          }).catch(function (e) { ko(e); brech.disabled = false; });
        };
        cadre.appendChild(el("div", { class: "row" }, [brech]));
      }
      if (abo.statut !== "resilie") {
        var bres = el("button", { class: "sec", text: "Résilier" });
        bres.onclick = function () {
          if (!confirm("Résilier l'abonnement ? Il court jusqu'à la fin de la période payée.")) return;
          lancer(bres, function () { return payer({ pro_resilier: client.id }); });
        };
        cadre.appendChild(el("div", { class: "row" }, [bres]));
      }
    } else if (!(fact && cgvOk)) {
      cadre.appendChild(el("p", { class: "mut", text: "Remplissez d'abord la facturation et acceptez les CGV (carte ci-dessus) pour pouvoir souscrire." }));
    } else {
      var cNum = el("input", { inputmode: "numeric", autocomplete: "cc-number", maxlength: "23", placeholder: "Numéro de carte" });
      var cMois = el("input", { inputmode: "numeric", autocomplete: "cc-exp-month", maxlength: "2", placeholder: "MM", style: "max-width:70px" });
      var cAnnee = el("input", { inputmode: "numeric", autocomplete: "cc-exp-year", maxlength: "4", placeholder: "AA", style: "max-width:80px" });
      var cCvc = el("input", { inputmode: "numeric", autocomplete: "cc-csc", maxlength: "4", placeholder: "CVC", style: "max-width:80px" });
      var zoneCarte = el("div", { id: "cap-abo" });
      var cadreBanque = el("div");
      var bsub = el("button", { text: "S'abonner : 6,00 € TTC par mois" });
      bsub.onclick = function () {
        bsub.disabled = true; msg.className = "mut"; msg.textContent = "Un instant…";
        payer({ pro_souscrire: client.id, captcha: jetonCaptcha || undefined,
          carte: { numero: cNum.value, mois: cMois.value, annee: cAnnee.value, cvc: cCvc.value } })
          .then(function (d) {
            cNum.value = ""; cCvc.value = "";
            if (d.etat === "paye") return tableau(user);
            if (d.etat === "refuse") { msg.className = "err"; msg.textContent = "La carte n'est pas passée. Vérifiez-la ou essayez-en une autre."; bsub.disabled = false; return; }
            if (d.etat === "authentification" && /^https:\/\//.test(d.url)) {
              msg.textContent = "Validez le paiement auprès de votre banque…";
              var cadreFrame = el("iframe", { src: d.url, style: "width:100%;height:480px;border:1px solid #ccc;border-radius:8px", title: "Validation bancaire" });
              cadreBanque.appendChild(cadreFrame);
              var essais = 0;
              (function relire() {
                payer({ confirmer: d.paiement }).then(function (r) {
                  if (r.etat === "paye") return tableau(user);
                  if (r.etat === "refuse") { msg.className = "err"; msg.textContent = "La banque n'a pas validé le paiement."; cadreBanque.textContent = ""; bsub.disabled = false; return; }
                  if (++essais < 60) setTimeout(relire, 4000);
                  else { msg.textContent = "La banque n'a pas encore répondu. Rechargez la page dans un moment."; }
                }).catch(function () { if (++essais < 60) setTimeout(relire, 4000); });
              })();
              return;
            }
            msg.textContent = "Paiement en cours de confirmation, rechargez la page dans un instant."; 
          })
          .catch(function (e) { ko(e); bsub.disabled = false; });
      };
      cadre.appendChild(el("p", { class: "mut", text: "5 € HT par mois (6,00 € TTC), 1000 messages inclus, résiliable à tout moment. Paiement par carte (validé par votre banque, 3D Secure) ou par prélèvement SEPA. Ouvert pour l'instant aux entreprises établies en France." }));
      cadre.appendChild(champ("Carte bancaire", cNum));
      cadre.appendChild(el("div", { class: "row" }, [cMois, cAnnee, cCvc]));
      cadre.appendChild(zoneCarte);
      cadre.appendChild(el("div", { class: "row" }, [bsub]));
      cadre.appendChild(cadreBanque);
      captcha(zoneCarte);

      // Prélèvement SEPA : IBAN + mobile, code reçu par SMS, mandat signé chez Michel (l'IBAN n'est jamais gardé).
      cadre.appendChild(el("h3", { text: "Ou par prélèvement SEPA" }));
      cadre.appendChild(el("p", { class: "mut", text: "Un code vous est envoyé par SMS pour signer le mandat de prélèvement (GOLDEN PRINT). Le mandat vous est ensuite envoyé par e-mail." }));
      var sIban = el("input", { autocomplete: "off", placeholder: "IBAN", spellcheck: "false" });
      var sTit = el("input", { autocomplete: "name", placeholder: "Titulaire du compte" });
      var sTel = el("input", { type: "tel", inputmode: "tel", autocomplete: "tel", placeholder: "Mobile du signataire (pour le code SMS)" });
      var sCode = el("input", { inputmode: "numeric", autocomplete: "one-time-code", maxlength: "6", placeholder: "Code reçu par SMS" });
      var zoneSepa = el("div", { id: "cap-sepa" });
      var zoneCode = el("div", { style: "display:none" });
      var bsepa = el("button", { text: "Recevoir le code par SMS" });
      var bsign = el("button", { text: "Signer le mandat et m'abonner" });
      bsepa.onclick = function () {
        bsepa.disabled = true; msg.className = "mut"; msg.textContent = "Un instant…";
        payer({ pro_souscrire: client.id, moyen: "sepa", captcha: jetonCaptcha || undefined, iban: sIban.value, titulaire: sTit.value, telephone: sTel.value })
          .then(function (d) {
            if (d.etat === "code") { msg.textContent = "Code envoyé au " + d.telephone + ". Il est valable 10 minutes."; zoneCode.style.display = ""; return; }
            msg.textContent = "Réponse inattendue, réessayez."; bsepa.disabled = false;
          })
          .catch(function (e) { ko(e); bsepa.disabled = false; });
      };
      bsign.onclick = function () {
        bsign.disabled = true; msg.className = "mut"; msg.textContent = "Signature en cours…";
        payer({ signer: { code: sCode.value, iban: sIban.value, titulaire: sTit.value } })
          .then(function (d) {
            sIban.value = ""; sCode.value = "";
            if (d.etat === "paye") return tableau(user);
            if (d.etat === "refuse") { msg.className = "err"; msg.textContent = d.raison === "iban" ? "L'IBAN a été refusé. Vérifiez-le." : "Le prélèvement a été refusé."; bsign.disabled = false; return; }
            msg.textContent = "Mandat signé. Le premier prélèvement est en cours : rechargez la page dans un instant.";
          })
          .catch(function (e) { ko(e); bsign.disabled = false; });
      };
      cadre.appendChild(champ("IBAN", sIban));
      cadre.appendChild(champ("Titulaire", sTit));
      cadre.appendChild(champ("Mobile", sTel));
      cadre.appendChild(zoneSepa);
      cadre.appendChild(el("div", { class: "row" }, [bsepa]));
      zoneCode.appendChild(champ("Code SMS", sCode));
      zoneCode.appendChild(el("div", { class: "row" }, [bsign]));
      cadre.appendChild(zoneCode);
      captcha(zoneSepa);
    }
    app.appendChild(cadre);

    // Réglages
    var nom = el("input", { value: client.nom, maxlength: "120" });
    var doms = el("input", { value: (client.domaines || []).join(", ") });
    var ton = el("select", {}, [el("option", { value: "pro", text: "Professionnel (sobre)" }), el("option", { value: "gersois", text: "Michel, le vieux Gersois bougon" })]);
    ton.value = client.ton;
    var contact = el("input", { value: client.contact, maxlength: "300", placeholder: "contact@monsite.fr, 05 00 00 00 00" });
    var consignes = el("textarea", { maxlength: "4000", placeholder: "Horaires, conditions de livraison, ce qu'il ne faut jamais promettre…" });
    consignes.value = client.consignes;
    var bs = el("button", { text: "Enregistrer" });
    bs.onclick = function () {
      var liste = doms.value.split(",").map(domaine).filter(Boolean);
      if (!liste.length || liste.some(function (d) { return !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d); })) { ko(new Error("Domaines invalides.")); return; }
      lancer(bs, async function () {
        var r = await sb.from("pro_clients").update({ nom: nom.value.trim(), domaines: liste, ton: ton.value, contact: contact.value.trim(), consignes: consignes.value }).eq("id", client.id);
        if (r.error) throw r.error;
        client = (await sb.from("pro_clients").select("*").eq("id", client.id).single()).data;
      });
    };
    app.appendChild(el("div", { class: "card" }, [
      el("h3", { text: "Réglages" }), champ("Nom", nom), champ("Domaines autorisés (séparés par des virgules)", doms),
      champ("Ton", ton), champ("Contact à donner aux clients", contact), champ("Consignes pour Michel", consignes),
      el("div", { class: "row" }, [bs]),
    ]));

    // Sources
    var liste = el("ul", { class: "src" });
    src.forEach(function (s) {
      var sup = el("button", { class: "sec", text: "Supprimer" });
      sup.onclick = function () { lancer(sup, function () { return appeler("supprimer", { source_id: s.id }); }); };
      liste.appendChild(el("li", {}, [el("span", { text: "[" + s.type + "] " + (s.titre || s.url) }), sup]));
    });
    var bsite = el("button", { text: "Lire mon site" });
    bsite.onclick = function () { lancer(bsite, function () { return appeler("site", {}).then(function (d) { ok(d.pages + " pages lues."); }); }); };
    var q = el("input", { maxlength: "300", placeholder: "Question fréquente" });
    var r = el("textarea", { maxlength: "2000", placeholder: "Votre réponse" });
    var bfaq = el("button", { text: "Ajouter à la FAQ" });
    bfaq.onclick = function () { lancer(bfaq, function () { return appeler("faq", { question: q.value, reponse: r.value }); }); };
    var tt = el("input", { maxlength: "200", placeholder: "Titre du document" });
    var tx = el("textarea", { placeholder: "Collez ici le texte (tarifs, conditions générales, notice…)", style: "min-height:140px" });
    var btx = el("button", { text: "Ajouter le texte" });
    btx.onclick = function () { lancer(btx, function () { return appeler("texte", { titre: tt.value, texte: tx.value }); }); };
    app.appendChild(el("div", { class: "card" }, [
      el("h3", { text: "Ce que Michel sait" }),
      el("p", { class: "mut", text: "Michel ne répond que d'après ces contenus." }),
      liste.children.length ? liste : el("p", { class: "mut", text: "Rien pour l'instant." }),
      el("div", { class: "row" }, [bsite]),
      el("p", { class: "mut", text: "La lecture du site suit le sitemap (40 pages au plus) et remplace les pages déjà lues." }),
    ]));
    app.appendChild(el("div", { class: "card" }, [el("h3", { text: "Ajouter une question fréquente" }), champ("Question", q), champ("Réponse", r), el("div", { class: "row" }, [bfaq])]));
    app.appendChild(el("div", { class: "card" }, [el("h3", { text: "Ajouter un document (texte)" }), champ("Titre", tt), tx, el("div", { class: "row" }, [btx])]));
    app.appendChild(msg);
  }

  async function charger(user) {
    var c = (await sb.from("pro_clients").select("*").eq("owner", user.id).order("created_at").limit(1)).data || [];
    if (!c.length) return ecranCreation(user);
    client = c[0];
    tableau(user);
  }

  async function demarrer() {
    var u = (await sb.auth.getUser()).data.user;
    if (!u) return ecranConnexion();
    charger(u);
  }
  demarrer();
})();
