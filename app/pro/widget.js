// Michel Pro : <script src="https://pro.michel.beer/widget.js" data-cle="VOTRE_CLE" async></script>
// Une bulle ouvre la conversation dans un cadre hébergé sur pro.michel.beer (aucun style ni script du site hôte n'y entre).
(function () {
  var s = document.currentScript;
  var cle = s && s.getAttribute("data-cle");
  if (!cle || !/^[0-9a-f]{24}$/.test(cle) || document.getElementById("michel-pro-bulle")) return;
  var base = new URL(s.src).origin;
  var couleur = (s.getAttribute("data-couleur") || "#8a2f1d").replace(/[^#0-9a-fA-F]/g, "").slice(0, 7);
  var bulle = document.createElement("button");
  bulle.id = "michel-pro-bulle";
  bulle.setAttribute("aria-label", "Poser une question");
  bulle.textContent = "\uD83D\uDCAC";
  bulle.style.cssText = "position:fixed;right:16px;bottom:16px;width:56px;height:56px;border-radius:28px;border:0;background:" + couleur + ";color:#fff;font-size:26px;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.3);z-index:2147483646";
  var cadre = null;
  bulle.onclick = function () {
    if (!cadre) {
      cadre = document.createElement("iframe");
      cadre.title = "Assistant du site";
      cadre.src = base + "/chat?cle=" + cle + "&c=" + encodeURIComponent(couleur);
      cadre.allow = "";
      cadre.style.cssText = "position:fixed;right:16px;bottom:84px;width:min(380px,calc(100vw - 32px));height:min(560px,calc(100vh - 110px));border:0;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.35);background:#fff;z-index:2147483647;display:none";
      document.body.appendChild(cadre);
    }
    var ouvert = cadre.style.display !== "none";
    cadre.style.display = ouvert ? "none" : "block";
    bulle.textContent = ouvert ? "\uD83D\uDCAC" : "\u2715";
  };
  document.body.appendChild(bulle);
})();
