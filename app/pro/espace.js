// Espace du professionnel : compte, réglages, sources de Michel et code à coller.
(async function () {
  var app = document.getElementById("app");
  var cfg = await fetch("/appli.json").then(function (r) { return r.json(); }).catch(function () { return null; });
  if (!cfg) { app.textContent = "Service indisponible."; return; }
  var sb = supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey);
  var client = null;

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
  function captcha(zone) {
    if (!cfg.turnstileSiteKey) return;
    var s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.onload = function () { turnstile.render(zone, { sitekey: cfg.turnstileSiteKey, callback: function (t) { jetonCaptcha = t; } }); };
    document.head.appendChild(s);
  }

  function ecranConnexion() {
    vider();
    var msg = el("p", { class: "mut" });
    var mail = el("input", { type: "email", autocomplete: "email", required: "" });
    var mdp = el("input", { type: "password", autocomplete: "current-password", minlength: "8", required: "" });
    var zone = el("div", { id: "cap" });
    function envoyer(creer) {
      msg.className = "mut"; msg.textContent = "Un instant…";
      var opts = jetonCaptcha ? { captchaToken: jetonCaptcha } : {};
      var p = creer ? sb.auth.signUp({ email: mail.value, password: mdp.value, options: opts })
                    : sb.auth.signInWithPassword({ email: mail.value, password: mdp.value, options: opts });
      p.then(function (r) {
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

  async function tableau(user) {
    vider();
    var src = (await sb.from("pro_sources").select("id,type,titre,url").eq("client_id", client.id).order("created_at")).data || [];
    var msg = el("p", { class: "mut", "aria-live": "polite" });
    function ok(t) { msg.className = "ok"; msg.textContent = t; }
    function ko(e) { msg.className = "err"; msg.textContent = e.message || String(e); }
    function lancer(bouton, fn) {
      bouton.disabled = true; msg.className = "mut"; msg.textContent = "En cours…";
      fn().then(function () { return tableau(user); }).catch(function (e) { ko(e); bouton.disabled = false; });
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
