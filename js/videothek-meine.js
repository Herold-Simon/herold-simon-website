/* Übersicht der gekauften oder gemieteten Videos im Katalog-Layout. */
(function () {
  if (!window.SB || !window.VT) return;
  var sb = window.VT.sb();
  var root = document.querySelector("[data-my-videos]");

  function cardHtml(product, expiry) {
    var thumb = product.thumbnail_url
      ? '<img src="' + window.SB.imgUrl(product.thumbnail_url) + '" alt="">'
      : '<div class="vt-thumb-empty">Kein Vorschaubild</div>';
    var href = product.kind === "video"
      ? "videothek-ansehen.html?id=" + encodeURIComponent(product.id)
      : "videothek-produkt.html?id=" + encodeURIComponent(product.id);
    return (
      '<article class="vt-card">' +
        '<div class="vt-thumb">' +
          '<a class="vt-thumb-link" href="' + href + '">' + thumb + "</a>" +
          '<a class="vt-rent-tag" href="' + href + '">Ansehen</a>' +
          window.VT.ownedBadge() +
          (product.kind === "bundle" ? '<span class="vt-kind-tag">Bundle</span>' : "") +
        "</div>" +
        '<a class="vt-card-body" href="' + href + '">' +
          "<h2>" + window.VT.escapeHtml(product.title) + "</h2>" +
          (product.subtitle ? '<p class="vt-subtitle">' + window.VT.escapeHtml(product.subtitle) + "</p>" : "") +
          (product.author ? '<p class="vt-author">' + window.VT.escapeHtml(product.author) + "</p>" : "") +
          '<p class="vt-access">' + window.VT.escapeHtml(expiry) + "</p>" +
        "</a>" +
      "</article>"
    );
  }

  window.VT.requireCustomer("videothek-meine.html").then(async function (session) {
    if (!session) return;
    var purchases = await sb.from("video_purchases")
      .select("product_id,expires_at,sale_mode,created_at")
      .eq("user_id", session.user.id)
      .order("created_at", { ascending: false });
    var rows = (purchases.data || []).filter(function (p) {
      return !p.expires_at || new Date(p.expires_at).getTime() > Date.now();
    });
    if (!rows.length) {
      root.innerHTML = '<p>Sie haben derzeit keine freigeschalteten Videos.</p><p><a class="btn" href="videothek.html">Zur Videothek</a></p>';
      return;
    }

    var productIds = rows.map(function (r) { return r.product_id; });
    var products = await sb.from("video_products").select("id,kind,title,subtitle,author,thumbnail_url").in("id", productIds);
    var byId = {};
    (products.data || []).forEach(function (p) { byId[p.id] = p; });

    root.innerHTML = rows.map(function (row) {
      var p = byId[row.product_id];
      if (!p) return "";
      var expiry = row.expires_at
        ? "Zugang bis " + new Date(row.expires_at).toLocaleString("de-DE")
        : "Dauerhafter Zugang";
      return cardHtml(p, expiry);
    }).join("");
  });
})();
