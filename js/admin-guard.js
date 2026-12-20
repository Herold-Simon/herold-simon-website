/* Admin-Seiten nur für das Admin-Konto freigeben. */
(function () {
  window.requireAdminPage = async function (sb, onOk) {
    var session = (await sb.auth.getSession()).data.session;
    if (!session) {
      window.location.href = "admin.html";
      return false;
    }
    var admin = await sb.rpc("is_admin");
    if (!admin.data) {
      await sb.auth.signOut();
      window.location.href = "admin.html";
      return false;
    }
    if (typeof onOk === "function") await onOk(session);
    return true;
  };
})();
