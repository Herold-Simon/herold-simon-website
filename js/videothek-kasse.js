/* Kasse: Rabattcode, PayPal/Karte oder 100%-Freischaltung. */
(function () {
  if (!window.SB || !window.VT) return;
  var sb = window.VT.sb();
  var id = new URLSearchParams(window.location.search).get("id");
  var root = document.querySelector("[data-checkout-root]");
  var product = null;
  var preview = null;
  var paypalReady = false;

  function setMsg(text, ok) {
    var el = document.querySelector("[data-checkout-msg]");
    if (!el) return;
    el.textContent = text || "";
    el.classList.toggle("admin-success", !!ok);
  }

  function currentCode() {
    var input = document.querySelector("[data-discount-input]");
    return input ? input.value.trim() : "";
  }

  async function refreshPreview() {
    var res = await sb.rpc("preview_video_discount", {
      p_code: currentCode() || null,
      p_product_id: id,
      p_tracking_slug: window.VT.currentRef() || null
    });
    if (res.error) {
      setMsg(res.error.message);
      return null;
    }
    preview = res.data;
    var priceEl = document.querySelector("[data-final-price]");
    var paypalWrap = document.querySelector("[data-paypal-wrap]");
    var freeBtn = document.querySelector("[data-free-btn]");
    if (!preview || preview.valid === false) {
      setMsg((preview && preview.message) || "Rabattcode ungültig.");
      if (paypalWrap) paypalWrap.style.display = "";
      if (freeBtn) freeBtn.style.display = "none";
      return preview;
    }
    if (!preview.percent) setMsg("", true);
    else if (preview.source === "link") setMsg(preview.percent + " % Rabatt über Ihren Link.", true);
    else setMsg(preview.percent + " % Rabatt angewendet.", true);
    if (priceEl) {
      if (preview.percent) {
        priceEl.innerHTML = '<span class="vt-price-old">' + window.VT.formatPrice(preview.original_price) + "</span> " +
          window.VT.formatPrice(preview.final_price);
      } else {
        priceEl.textContent = window.VT.formatPrice(preview.final_price);
      }
    }
    var free = Number(preview.final_price) <= 0;
    if (paypalWrap) paypalWrap.style.display = free ? "none" : "";
    if (freeBtn) freeBtn.style.display = free ? "" : "none";
    if (!free) renderPayPal();
    return preview;
  }

  async function finishPurchase(orderId) {
    var res = await sb.rpc("complete_video_purchase", {
      p_product_id: id,
      p_paypal_order_id: orderId || null,
      p_discount_code: currentCode() || null,
      p_tracking_slug: window.VT.currentRef() || null
    });
    if (res.error) throw res.error;
    window.location.href = product.kind === "video"
      ? "videothek-ansehen.html?id=" + encodeURIComponent(id)
      : "videothek-meine.html";
  }

  function renderPayPal() {
    var container = document.getElementById("paypal-button-container");
    if (!container || paypalReady || typeof paypal === "undefined") return;
    paypalReady = true;
    container.innerHTML = "";

    function build(fundingSource, style) {
      return {
        fundingSource: fundingSource,
        style: style,
        createOrder: function (data, actions) {
          var amount = preview && preview.valid !== false ? Number(preview.final_price) : Number(product.price);
          if (!amount || amount <= 0) return actions.reject();
          return actions.order.create({
            application_context: {
              brand_name: "Dr. Herold & Dr. Simon",
              locale: "de-DE",
              landing_page: "NO_PREFERENCE",
              user_action: "PAY_NOW"
            },
            purchase_units: [{
              amount: { value: amount.toFixed(2), currency_code: "EUR" },
              description: (product.sale_mode === "buy" ? "Kauf: " : "Miete: ") + product.title
            }]
          });
        },
        onApprove: function (data, actions) {
          return actions.order.capture().then(function (details) {
            return finishPurchase(details.id || data.orderID);
          }).catch(function (err) {
            setMsg("Zahlung erfasst, Freischaltung fehlgeschlagen: " + (err.message || err));
          });
        },
        onError: function () {
          setMsg("Es ist ein Fehler bei der Zahlung aufgetreten. Bitte versuchen Sie es erneut.");
        }
      };
    }

    var sources = [
      { source: paypal.FUNDING.PAYPAL, style: { layout: "vertical", color: "gold", shape: "pill", label: "paypal", height: 48 } },
      { source: paypal.FUNDING.CARD, style: { layout: "vertical", color: "black", shape: "pill", label: "pay", height: 48 } }
    ];
    sources.forEach(function (item) {
      var btn = paypal.Buttons(build(item.source, item.style));
      if (btn.isEligible()) btn.render("#paypal-button-container");
    });
  }

  function loadPayPal() {
    if (window.paypal) { renderPayPal(); return; }
    var s = document.createElement("script");
    s.src = "https://www.paypal.com/sdk/js?client-id=" +
      encodeURIComponent(window.VT.PAYPAL_CLIENT_ID) +
      "&currency=EUR&intent=capture&locale=de_DE&disable-funding=paylater,venmo";
    s.onload = renderPayPal;
    s.onerror = function () { setMsg("PayPal konnte nicht geladen werden."); };
    document.head.appendChild(s);
  }

  (async function () {
    if (!id) { root.innerHTML = "<p>Kein Angebot ausgewählt.</p>"; return; }

    var prodRes = await sb.from("video_products").select("*").eq("id", id).maybeSingle();
    product = prodRes.data;
    if (!product || !product.published) {
      root.innerHTML = "<p>Dieses Angebot ist nicht verfügbar.</p>";
      return;
    }
    await window.VT.loadLinkDiscount();
    if (window.VT.canWatchFree(product)) {
      window.location.replace("videothek-ansehen.html?id=" + encodeURIComponent(id));
      return;
    }
    var session = await window.VT.requireCustomer("videothek-kasse.html?id=" + encodeURIComponent(id));
    if (!session) return;
    var access = await window.VT.loadAccessMap();
    if (access[product.id]) {
      window.location.href = product.kind === "video"
        ? "videothek-ansehen.html?id=" + encodeURIComponent(id)
        : "videothek-meine.html";
      return;
    }

    root.innerHTML =
      '<div class="course-form-card vt-checkout-card">' +
        "<h1>" + window.VT.saleLabel(product) + ": " + window.VT.escapeHtml(product.title) + "</h1>" +
        (product.subtitle ? '<p class="vt-subtitle">' + window.VT.escapeHtml(product.subtitle) + "</p>" : "") +
        '<p class="vt-access">' + window.VT.accessHint(product) + "</p>" +
        '<p>Preis: <strong data-final-price>' + window.VT.formatPrice(product.price) + "</strong></p>" +
        '<label class="course-field"><span>Rabattcode</span>' +
          '<input type="text" data-discount-input placeholder="Optional"></label>' +
        '<button type="button" class="btn btn-outline" data-apply-discount>Rabattcode prüfen</button>' +
        '<div data-paypal-wrap><div id="paypal-button-container" class="donate-paypal"></div>' +
        '<p class="donate-hint">Bezahlen Sie mit PayPal oder direkt mit Kredit- oder Debitkarte – ein PayPal-Konto ist dafür nicht nötig.</p></div>' +
        '<button type="button" class="btn" data-free-btn style="display:none;">Kostenlos freischalten</button>' +
        '<p class="admin-error" data-checkout-msg></p>' +
      "</div>";

    document.querySelector("[data-apply-discount]").addEventListener("click", function () {
      paypalReady = false;
      refreshPreview();
    });
    document.querySelector("[data-free-btn]").addEventListener("click", async function () {
      try {
        await refreshPreview();
        if (!preview || preview.valid === false || Number(preview.final_price) > 0) {
          setMsg("Für dieses Angebot ist eine Zahlung nötig.");
          return;
        }
        try {
          await finishPurchase(null);
        } catch (purchaseErr) {
          if (window.VT.canWatchFree(product) || (preview && Number(preview.final_price) <= 0 && preview.source === "link")) {
            window.location.href = product.kind === "video"
              ? "videothek-ansehen.html?id=" + encodeURIComponent(id)
              : "videothek.html";
            return;
          }
          throw purchaseErr;
        }
      } catch (ex) {
        setMsg(ex.message || "Freischaltung fehlgeschlagen.");
      }
    });

    preview = { valid: true, final_price: product.price, percent: 0, source: "none" };
    loadPayPal();
    refreshPreview();
  })();
})();
