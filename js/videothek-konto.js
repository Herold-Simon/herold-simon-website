/* Konto erstellen oder anmelden – ohne E-Mail-Bestätigung und ohne 2FA. */
(function () {
  if (!window.SB || !window.VT) return;
  var sb = window.VT.sb();
  var registerForm = document.querySelector("[data-register-form]");
  var loginForm = document.querySelector("[data-login-form]");
  var registerErr = document.querySelector("[data-register-error]");
  var loginErr = document.querySelector("[data-login-error]");

  function authErrorText(err, fallback) {
    var msg = String((err && err.message) || "").toLowerCase();
    if (msg.indexOf("password") !== -1 && (msg.indexOf("least") !== -1 || msg.indexOf("short") !== -1 || msg.indexOf("weak") !== -1 || msg.indexOf("invalid") !== -1)) {
      return "Das Passwort ist ungültig. Bitte mindestens 8 Zeichen verwenden.";
    }
    if (msg.indexOf("already") !== -1 || msg.indexOf("registered") !== -1) {
      return "Für diese E-Mail-Adresse gibt es bereits ein Konto. Bitte melden Sie sich an.";
    }
    if (msg.indexOf("email") !== -1 && (msg.indexOf("invalid") !== -1 || msg.indexOf("valid") !== -1)) {
      return "Bitte eine gültige E-Mail-Adresse eingeben.";
    }
    return (err && err.message) || fallback;
  }

  function showTab(name) {
    document.querySelectorAll("[data-auth-tab]").forEach(function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-auth-tab") === name);
    });
    document.querySelectorAll("[data-auth-panel]").forEach(function (panel) {
      panel.style.display = panel.getAttribute("data-auth-panel") === name ? "" : "none";
    });
  }

  document.querySelectorAll("[data-auth-tab]").forEach(function (btn) {
    btn.addEventListener("click", function () { showTab(btn.getAttribute("data-auth-tab")); });
  });

  window.VT.getSession().then(async function (session) {
    if (!session) return;
    window.location.href = window.VT.takeNext("videothek.html");
  });

  if (registerForm) {
    registerForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      registerErr.textContent = "";
      var email = registerForm.email.value.trim();
      var password = registerForm.password.value;
      var password2 = registerForm.password2.value;
      if (!email) {
        registerErr.textContent = "Bitte eine E-Mail-Adresse eingeben.";
        return;
      }
      if (email.toLowerCase() === window.VT.ADMIN_EMAIL) {
        registerErr.textContent = "Diese E-Mail-Adresse kann hier nicht verwendet werden.";
        return;
      }
      if (!password) {
        registerErr.textContent = "Bitte ein Passwort eingeben.";
        return;
      }
      if (password.length < 8) {
        registerErr.textContent = "Das Passwort muss mindestens 8 Zeichen haben.";
        return;
      }
      if (password !== password2) {
        registerErr.textContent = "Die Passwörter stimmen nicht überein.";
        return;
      }
      var btn = registerForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = "Konto wird erstellt …";
      try {
        var sign = await sb.auth.signUp({ email: email, password: password });
        if (sign.error) throw sign.error;
        if (!sign.data.session) {
          var login = await sb.auth.signInWithPassword({ email: email, password: password });
          if (login.error) throw login.error;
        }
        window.location.href = window.VT.takeNext("videothek.html");
      } catch (ex) {
        registerErr.textContent = authErrorText(ex, "Konto konnte nicht erstellt werden.");
        btn.disabled = false;
        btn.textContent = "Konto erstellen";
      }
    });
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async function (e) {
      e.preventDefault();
      loginErr.textContent = "";
      var email = loginForm.email.value.trim();
      var password = loginForm.password.value;
      if (!email || !password) {
        loginErr.textContent = "Bitte E-Mail und Passwort eingeben.";
        return;
      }
      var btn = loginForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      btn.textContent = "Anmeldung …";
      var res = await sb.auth.signInWithPassword({ email: email, password: password });
      if (res.error) {
        loginErr.textContent = "Anmeldung fehlgeschlagen. Bitte E-Mail und Passwort prüfen.";
        btn.disabled = false;
        btn.textContent = "Anmelden";
        return;
      }
      window.location.href = window.VT.takeNext("videothek.html");
    });
  }
})();
