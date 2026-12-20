/* Produktdetail: Video oder Bundle mieten/kaufen. */
(function () {
  if (!window.SB || !window.VT) return;
  var sb = window.VT.sb();
  var root = document.querySelector("[data-product-root]");
  var id = new URLSearchParams(window.location.search).get("id");

  function goCheckout() {
    window.VT.getSession().then(async function (session) {
      var next = "videothek-kasse.html?id=" + encodeURIComponent(id);
      if (!session) {
        window.VT.rememberNext(next);
        window.location.href = "videothek-konto.html";
        return;
      }
      window.location.href = next;
    });
  }

  if (!id) {
    root.innerHTML = "<p>Dieses Angebot wurde nicht gefunden.</p>";
    return;
  }

  Promise.all([
    sb.from("video_products").select("id,kind,title,subtitle,author,thumbnail_url,price,sale_mode,rental_hours,published").eq("id", id).maybeSingle(),
    window.VT.loadAccessMap(),
    window.VT.loadLinkDiscount()
  ]).then(async function (results) {
    var product = results[0].data;
    var access = results[1] || {};
    if (!product || product.published === false) {
      root.innerHTML = "<p>Dieses Angebot ist nicht verfügbar.</p>";
      return;
    }
    if (window.VT.canWatchFree(product)) {
      window.location.replace("videothek-ansehen.html?id=" + encodeURIComponent(id));
      return;
    }

    var bundleVideos = [];
    if (product.kind === "bundle") {
      var items = await sb.from("video_bundle_items").select("video_id,sort_order").eq("bundle_id", product.id).order("sort_order", { ascending: true });
      var ids = (items.data || []).map(function (i) { return i.video_id; });
      if (ids.length) {
        var vids = await sb.from("video_products").select("id,title,subtitle,thumbnail_url").in("id", ids);
        var byId = {};
        (vids.data || []).forEach(function (v) { byId[v.id] = v; });
        bundleVideos = ids.map(function (vid) { return byId[vid]; }).filter(Boolean);
      }
    }

    var owned = !!access[product.id];
    var thumb = product.thumbnail_url
      ? '<img src="' + window.SB.imgUrl(product.thumbnail_url) + '" alt="">'
      : '<div class="vt-thumb-empty">Kein Vorschaubild</div>';

    var actions = "";
    if (owned && product.kind === "video") {
      actions = '<a class="btn" href="videothek-ansehen.html?id=' + encodeURIComponent(product.id) + '">Video ansehen</a>';
    } else if (owned && product.kind === "bundle") {
      actions = '<a class="btn" href="videothek-meine.html">Zu meinen Videos</a>';
    } else {
      actions = '<button type="button" class="btn" data-buy-btn>' + window.VT.saleLabel(product) + "</button>";
    }

    var bundleHtml = "";
    if (product.kind === "bundle") {
      bundleHtml = '<div class="vt-bundle-list"><h2>Enthaltene Videos</h2>' +
        (bundleVideos.length
          ? bundleVideos.map(function (v) {
              var watch = owned
                ? '<a class="btn btn-small" href="videothek-ansehen.html?id=' + encodeURIComponent(v.id) + '">Ansehen</a>'
                : "";
              return '<div class="vt-bundle-item"><strong>' + window.VT.escapeHtml(v.title) + "</strong>" + watch + "</div>";
            }).join("")
          : "<p>In diesem Bundle sind noch keine Videos hinterlegt.</p>") +
        "</div>";
    }

    root.innerHTML =
      '<div class="vt-detail">' +
        '<div class="vt-thumb vt-detail-thumb">' + thumb +
          '<span class="vt-price-tag">' + window.VT.priceHtml(product) + "</span>" +
        "</div>" +
        '<div class="vt-detail-body">' +
          (product.kind === "bundle" ? '<span class="vt-kind-inline">Bundle</span>' : "") +
          "<h1>" + window.VT.escapeHtml(product.title) + "</h1>" +
          (owned ? window.VT.ownedBadge(true) : "") +
          (product.subtitle ? '<p class="vt-subtitle">' + window.VT.escapeHtml(product.subtitle) + "</p>" : "") +
          (product.author ? '<p class="vt-author">von ' + window.VT.escapeHtml(product.author) + "</p>" : "") +
          '<p class="vt-access">' + window.VT.accessHint(product, owned ? access[product.id] : null) + "</p>" +
          '<p class="vt-detail-price">' + window.VT.priceHtml(product) + "</p>" +
          actions +
        "</div>" +
      "</div>" + bundleHtml;

    var buyBtn = root.querySelector("[data-buy-btn]");
    if (buyBtn) buyBtn.addEventListener("click", goCheckout);
  });
})();
