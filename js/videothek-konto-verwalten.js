/* Kontoverwaltung: Passwort ändern und Konto löschen. */
(function () {
  if (!window.SB || !window.VT) return;
  var sb = window.VT.sb();
  var emailEl = document.querySelector("[data-account-email]");
  var passwordForm = document.querySelector("[data-password-form]");
  var passwordErr = document.querySelector("[data-password-error]");
  var passwordOk = document.querySelector("[data-password-ok]");
  var deleteBtn = document.querySelector("[data-delete-account]");
  var deleteConfirm = document.querySelector("[data-delete-confirm]");
  var deleteErr = document.querySelector("[data-delete-error]");

  window.VT.requireCustomer("videothek-konto-verwalten.html").then(function (session) {
    if (!session) return;
    if (emailEl) emailEl.textContent = session.user.email || "";
    window.VT.isAdminSession().then(function (isAdmin) {
      var danger = document.querySelector(".vt-account-danger");
      if (isAdmin && danger) danger.style.display = "none";
    });

    if (passwordForm) {
      passwordForm.addEventListener("submit", async function (e) {
        e.preventDefault();
        passwordErr.textContent = "";
        passwordOk.textContent = "";
        var current = passwordForm.current.value;
        var password = passwordForm.password.value;
        var password2 = passwordForm.password2.value;
        if (!password) {
          passwordErr.textContent = "Bitte ein neues Passwort eingeben.";
          return;
        }
        if (password.length < 8) {
          passwordErr.textContent = "Das neue Passwort muss mindestens 8 Zeichen haben.";
          return;
        }
        if (password !== password2) {
          passwordErr.textContent = "Die Passwörter stimmen nicht überein.";
          return;
        }
        var btn = passwordForm.querySelector('button[type="submit"]');
        btn.disabled = true;
        btn.textContent = "Wird gespeichert …";
        var check = await sb.auth.signInWithPassword({
          email: session.user.email,
          password: current
        });
        if (check.error) {
          passwordErr.textContent = "Das aktuelle Passwort ist nicht korrekt.";
          btn.disabled = false;
          btn.textContent = "Passwort speichern";
          return;
        }
        var updated = await sb.auth.updateUser({ password: password });
        btn.disabled = false;
        btn.textContent = "Passwort speichern";
        if (updated.error) {
          passwordErr.textContent = updated.error.message || "Das Passwort konnte nicht geändert werden.";
          return;
        }
        passwordForm.reset();
        passwordOk.textContent = "Das Passwort wurde geändert.";
      });
    }

    if (deleteBtn) {
      deleteBtn.addEventListener("click", async function () {
        deleteErr.textContent = "";
        if (!deleteConfirm || !deleteConfirm.checked) {
          deleteErr.textContent = "Bitte bestätigen Sie, dass der Zugriff auf alle Videos verloren geht.";
          return;
        }
        if (!window.confirm("Konto wirklich löschen? Der Zugriff auf alle gemieteten und gekauften Videos geht verloren.")) return;
        deleteBtn.disabled = true;
        deleteBtn.textContent = "Konto wird gelöscht …";
        var res = await sb.rpc("delete_own_video_account");
        if (res.error) {
          deleteErr.textContent = res.error.message || "Das Konto konnte nicht gelöscht werden.";
          deleteBtn.disabled = false;
          deleteBtn.textContent = "Konto löschen";
          return;
        }
        await sb.auth.signOut();
        window.location.href = "videothek.html";
      });
    }
  });
})();
