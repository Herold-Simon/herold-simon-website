/* Öffentliche Videothek: Katalog, Preis-Tag und fehlertolerante Suche. */
(function () {
  if (!window.SB || !window.VT) return;
  var sb = window.VT.sb();
  var grid = document.querySelector("[data-videothek-grid]");
  var empty = document.querySelector("[data-videothek-empty]");
  var none = document.querySelector("[data-videothek-none]");
  var search = document.querySelector("[data-videothek-search]");
  var products = [];
  var access = {};

  function normalize(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function editDistance(a, b) {
    if (a === b) return 0;
    if (!a.length || !b.length) return Math.max(a.length, b.length);
    if (Math.abs(a.length - b.length) > 2) return 3;
    var prev = [];
    var curr = [];
    var i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      curr[0] = i;
      var rowMin = curr[0];
      for (j = 1; j <= b.length; j++) {
        var cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        if (curr[j] < rowMin) rowMin = curr[j];
      }
      if (rowMin > 2) return 3;
      var swap = prev;
      prev = curr;
      curr = swap;
    }
    return prev[b.length];
  }

  function tokenScore(token, words, hay) {
    if (hay.indexOf(token) !== -1) return 90;
    var best = 0;
    words.forEach(function (word) {
      if (word.indexOf(token) === 0) best = Math.max(best, 82);
      else if (token.length >= 3 && word.indexOf(token) !== -1) best = Math.max(best, 74);
      var dist = editDistance(token, word.slice(0, Math.min(word.length, token.length + 2)));
      var limit = token.length <= 4 ? 1 : 2;
      if (dist <= limit) best = Math.max(best, 78 - dist * 12);
    });
    return best;
  }

  function fuzzyScore(query, product) {
    var q = normalize(query);
    if (!q) return 1;
    var hay = normalize([product.title, product.subtitle, product.author].join(" "));
    if (!hay) return 0;
    if (hay.indexOf(q) !== -1) return 120 - hay.indexOf(q);
    var tokens = q.split(" ").filter(Boolean);
    var words = hay.split(" ").filter(Boolean);
    var total = 0;
    for (var i = 0; i < tokens.length; i++) {
      var score = tokenScore(tokens[i], words, hay);
      if (score < 50) return 0;
      total += score;
    }
    return total / tokens.length;
  }

  function cardHtml(product, owned) {
    var thumb = product.thumbnail_url
      ? '<img src="' + window.SB.imgUrl(product.thumbnail_url) + '" alt="">'
      : '<div class="vt-thumb-empty">Kein Vorschaubild</div>';
    var free = window.VT.canWatchFree(product);
    var canWatch = owned || free;
    var label = canWatch ? "Ansehen" : window.VT.saleLabel(product);
    var href = canWatch && product.kind === "video"
      ? "videothek-ansehen.html?id=" + encodeURIComponent(product.id)
      : "videothek-produkt.html?id=" + encodeURIComponent(product.id);
    var bodyHref = free && product.kind === "video" ? href : "videothek-produkt.html?id=" + encodeURIComponent(product.id);
    return (
      '<article class="vt-card">' +
        '<div class="vt-thumb">' +
          '<a class="vt-thumb-link" href="' + href + '">' + thumb + "</a>" +
          '<a class="vt-rent-tag" href="' + href + '">' + window.VT.escapeHtml(label) + "</a>" +
          '<span class="vt-price-tag">' + window.VT.priceHtml(product) + "</span>" +
          (owned && !free ? window.VT.ownedBadge() : "") +
          (product.kind === "bundle" ? '<span class="vt-kind-tag">Bundle</span>' : "") +
        "</div>" +
        '<a class="vt-card-body" href="' + bodyHref + '">' +
          "<h2>" + window.VT.escapeHtml(product.title) + "</h2>" +
          (product.subtitle ? '<p class="vt-subtitle">' + window.VT.escapeHtml(product.subtitle) + "</p>" : "") +
          (product.author ? '<p class="vt-author">' + window.VT.escapeHtml(product.author) + "</p>" : "") +
          '<p class="vt-access">' + window.VT.accessHint(product, owned ? access[product.id] : null) + "</p>" +
        "</a>" +
      "</article>"
    );
  }

  function catalogOrder(a, b) {
    var ao = Number(a.sort_order);
    var bo = Number(b.sort_order);
    if (!isFinite(ao)) ao = 0;
    if (!isFinite(bo)) bo = 0;
    if (ao !== bo) return ao - bo;
    return String(a.title || "").localeCompare(String(b.title || ""), "de");
  }

  function render() {
    var query = search ? search.value : "";
    var ranked;
    if (!normalize(query)) {
      ranked = products.slice().sort(catalogOrder).map(function (p) {
        return { product: p, score: 1 };
      });
    } else {
      ranked = products.map(function (p) {
        return { product: p, score: fuzzyScore(query, p) };
      }).filter(function (row) { return row.score > 0; });
      ranked.sort(function (a, b) {
        if (b.score !== a.score) return b.score - a.score;
        return catalogOrder(a.product, b.product);
      });
    }
    if (!products.length) {
      if (empty) empty.style.display = "";
      if (none) none.style.display = "none";
      grid.innerHTML = "";
      return;
    }
    if (empty) empty.style.display = "none";
    if (!ranked.length) {
      grid.innerHTML = "";
      if (none) none.style.display = "";
      return;
    }
    if (none) none.style.display = "none";
    grid.innerHTML = ranked.map(function (row) {
      return cardHtml(row.product, !!access[row.product.id]);
    }).join("");
  }

  if (search) search.addEventListener("input", render);

  Promise.all([
    sb.from("video_products").select("id,kind,title,subtitle,author,thumbnail_url,price,sale_mode,rental_hours,published,sort_order").eq("published", true).order("sort_order", { ascending: true }).order("created_at", { ascending: false }),
    window.VT.loadAccessMap(),
    window.VT.loadLinkDiscount()
  ]).then(function (results) {
    var res = results[0];
    access = results[1] || {};
    if (res.error) {
      if (grid) grid.innerHTML = "<p>Die Videothek konnte nicht geladen werden.</p>";
      return;
    }
    products = res.data || [];
    render();
  });
})();
