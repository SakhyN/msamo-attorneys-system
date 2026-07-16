// authGuard.js — Msamo Attorneys SaaS v4
// Redirects unauthenticated users to login.
(function () {
  "use strict";
  firebase.auth().onAuthStateChanged(function (user) {
    if (!user) {
      window.location.replace("login.html");
    }
  });
})();
