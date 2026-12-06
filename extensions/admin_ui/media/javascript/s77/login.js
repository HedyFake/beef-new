//
// Security77 No Escape - login controller (modernized, dependency-free)
// Posts credentials to the admin UI authentication endpoint and redirects
// to the control panel on success.
//
(function () {
  "use strict";

  var BASE = (window.S77_BASE || "/ui").replace(/\/$/, "");
  var form = document.getElementById("login-form");
  var errBox = document.getElementById("login-error");
  var btn = document.getElementById("login-btn");

  function showError(msg) {
    errBox.textContent = msg || "Invalid username or password.";
    errBox.classList.add("show");
  }

  function submit() {
    errBox.classList.remove("show");
    btn.disabled = true;
    btn.textContent = "Authenticating…";

    var body = new URLSearchParams();
    body.set("username-cfrm", document.getElementById("user").value);
    body.set("password-cfrm", document.getElementById("pass").value);

    fetch(BASE + "/authentication/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    })
      .then(function (r) { return r.json().catch(function () { return { success: false }; }); })
      .then(function (data) {
        if (data && data.success) {
          window.location.href = BASE + "/panel";
        } else {
          showError("Invalid username or password.");
          reset();
        }
      })
      .catch(function () {
        showError("Could not reach the server. Check your connection.");
        reset();
      });
  }

  function reset() {
    btn.disabled = false;
    btn.textContent = "Authenticate";
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    submit();
  });
})();
