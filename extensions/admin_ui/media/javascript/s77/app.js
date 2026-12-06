//
// Security77 No Escape - Control Panel SPA (modern, dependency-free)
// Full feature-parity rebuild of the classic panel, talking to the real APIs.
//
// Admin-UI endpoints (session cookie, some need the page nonce):
//   GET  <base>/modules/getRestfulApiToken.json
//   GET  <base>/modules/select/commandmodules/tree.json?zombie_session=S   (colored, nested, counted tree)
//   GET  <base>/modules/commandmodule/commands.json?zombie_session=S&command_module_id=M&nonce=N
//   POST <base>/modules/commandmodule/reexecute        (command_id, nonce)
//   POST <base>/authentication/logout                  (nonce)
// REST endpoints (?token=T):
//   GET  /api/hooks/                                   /api/hooks/:session/delete
//   GET  /api/logs/:session
//   GET  /api/modules/:id                              (options)
//   POST /api/modules/:session/:id      (JSON body)    -> {success, command_id}
//   GET  /api/modules/:session/:id/:cmd                -> results
//   GET  /api/network/hosts/:session    /api/network/services/:session
//   GET  /api/requester/requests/:session   GET /api/requester/response/:id   POST /api/requester/send/:session
//   GET  /api/xssrays/rays/:session     POST /api/xssrays/scan/:session
//
(function () {
  "use strict";

  var BASE = (window.S77_BASE || "/ui").replace(/\/$/, "");
  var POLL_MS = 5000;

  var state = {
    token: "",
    online: [], offline: [],
    selected: null, selectedInfo: null,
    activeTab: "overview",
    tree: null, treeFilter: "",
    curModuleId: null, curModuleName: null,
    filter: ""
  };

  // ---- DOM helpers ------------------------------------------------------
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "class") e.className = attrs[k];
      else if (k === "html") e.innerHTML = attrs[k];
      else if (k === "text") e.textContent = attrs[k];
      else if (k.indexOf("on") === 0 && typeof attrs[k] === "function") e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    }
    (children || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]; }); }
  function nonce() { var n = document.getElementById("nonce"); return n ? n.value : ""; }
  function toast(msg, kind) {
    var t = el("div", { class: "toast " + (kind || ""), text: msg });
    $("#toasts").appendChild(t);
    setTimeout(function () { t.style.opacity = "0"; setTimeout(function () { t.remove(); }, 250); }, 3200);
  }

  // ---- API --------------------------------------------------------------
  function getToken() {
    return fetch(BASE + "/modules/getRestfulApiToken.json", { credentials: "same-origin" })
      .then(function (r) { return r.json(); }).then(function (d) { state.token = d.token; return d.token; });
  }
  function api(path) {
    var sep = path.indexOf("?") === -1 ? "?" : "&";
    return fetch("/api" + path + sep + "token=" + encodeURIComponent(state.token), { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function apiPost(path, obj) {
    var sep = path.indexOf("?") === -1 ? "?" : "&";
    return fetch("/api" + path + sep + "token=" + encodeURIComponent(state.token), {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify(obj || {})
    }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function apiPostForm(path, params) {
    var sep = path.indexOf("?") === -1 ? "?" : "&";
    var body = new URLSearchParams(); for (var k in params) body.set(k, params[k]);
    return fetch("/api" + path + sep + "token=" + encodeURIComponent(state.token), {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString()
    }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
  }
  function uiGet(path) { return fetch(BASE + path, { credentials: "same-origin" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); }
  function uiPostForm(path, params) {
    var body = new URLSearchParams(); for (var k in params) body.set(k, params[k]);
    return fetch(BASE + path, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() })
      .then(function (r) { return r.text(); });
  }

  // ---- category descriptions (bilingual) --------------------------------
  var CAT_INFO = {
    "browser": "Pengintaian peramban: deteksi jenis, versi, plugin, dan DOM korban.",
    "host": "Rekonaisans host: OS, perangkat keras, dan info sistem korban.",
    "hooked domain": "Operasi pada domain tempat peramban ter-hook (cookie, redirect, defacement).",
    "social engineering": "Rekayasa sosial: pop-up palsu, phishing, dan clickjacking.",
    "network": "Penemuan jaringan/intranet: port scan, ping sweep, identifikasi perangkat lokal.",
    "exploits": "Eksploitasi kerentanan spesifik pada perangkat/aplikasi korban.",
    "persistence": "Mempertahankan akses: pop-under & iframe agar koneksi tak terputus.",
    "ipec": "Inter-protocol Exploitation & Communication.",
    "metasploit": "Integrasi Metasploit untuk eksploitasi tingkat lanjut.",
    "phonegap": "Serangan aplikasi mobile berbasis PhoneGap/Cordova.",
    "chrome extensions": "Serangan terhadap ekstensi/Chrome.",
    "misc": "Modul lain-lain & utilitas.", "debug": "Modul untuk debugging & pengembangan."
  };
  function catDesc(cat) { var k = String(cat || "").toLowerCase(); for (var key in CAT_INFO) if (k.indexOf(key) !== -1) return CAT_INFO[key]; return ""; }
  function statusColor(s) { return s === 0 ? "var(--online)" : s === 2 ? "var(--warn)" : s === 3 ? "var(--accent)" : "var(--muted)"; }
  function statusTitle(s) { return s === 0 ? "Works, invisible to target" : s === 2 ? "Works, may be visible to target" : s === 3 ? "Does not work against this target" : "Not verified against this target"; }

  // ---- hooked-browser sidebar ------------------------------------------
  function flag(cc) {
    if (!cc || cc.length !== 2) return "🌐";
    var A = 0x1F1E6, b = "A".charCodeAt(0);
    return String.fromCodePoint(A + cc.toUpperCase().charCodeAt(0) - b, A + cc.toUpperCase().charCodeAt(1) - b);
  }
  function refreshHooks() {
    return api("/hooks/").then(function (d) {
      var hb = (d && d["hooked-browsers"]) || { online: {}, offline: {} };
      state.online = Object.keys(hb.online || {}).map(function (k) { return hb.online[k]; });
      state.offline = Object.keys(hb.offline || {}).map(function (k) { return hb.offline[k]; });
      $("#count-online").textContent = state.online.length;
      $("#count-offline").textContent = state.offline.length;
      renderHookList();
      // keep selected info fresh
      if (state.selected) {
        var all = state.online.concat(state.offline);
        var found = all.filter(function (b) { return b.session === state.selected; })[0];
        if (found) state.selectedInfo = found;
      }
    }).catch(function () {});
  }
  function matchFilter(b) {
    if (!state.filter) return true;
    return [b.ip, b.name, b.version, b.os, b.os_version, b.domain, b.page_uri].join(" ").toLowerCase().indexOf(state.filter) !== -1;
  }
  function hookItem(b, online) {
    var it = el("div", { class: "hb-item" + (state.selected === b.session ? " active" : "") }, [
      el("span", { class: "flag", text: flag(b.country_code) }),
      el("div", { class: "hb-main" }, [
        el("div", { class: "l1" }, [document.createTextNode((b.name || "Unknown") + (b.version ? " " + b.version : ""))]),
        el("div", { class: "l2", text: (b.ip || "?") + (b.os ? " · " + b.os : "") })
      ]),
      el("span", { class: "st", style: "background:" + (online ? "var(--online)" : "var(--offline)") })
    ]);
    it.addEventListener("click", function () { selectBrowser(b); });
    return it;
  }
  function renderHookList() {
    var list = $("#hb-list"); list.innerHTML = "";
    var on = state.online.filter(matchFilter), off = state.offline.filter(matchFilter);
    if (!on.length && !off.length) { list.appendChild(el("div", { class: "empty-hint", html: "No hooked browsers yet.<br>Serve the hook to a target and it will appear here." })); return; }
    if (on.length) { list.appendChild(el("div", { class: "hb-group-label" }, [el("span", { class: "dot on", style: "width:7px;height:7px;border-radius:50%" }), "Online (" + on.length + ")"])); on.forEach(function (b) { list.appendChild(hookItem(b, true)); }); }
    if (off.length) { list.appendChild(el("div", { class: "hb-group-label" }, [el("span", { class: "dot off", style: "width:7px;height:7px;border-radius:50%" }), "Offline (" + off.length + ")"])); off.forEach(function (b) { list.appendChild(hookItem(b, false)); }); }
  }
  function selectBrowser(b) {
    state.selected = b.session; state.selectedInfo = b; state.activeTab = "details";
    state.tree = null; state.curModuleId = null;
    renderHookList(); renderTabs(); renderView();
  }

  // ---- tabs -------------------------------------------------------------
  function ICON(n) {
    var p = {
      overview: '<path d="M3 12l9-9 9 9"/><path d="M5 10v10h14V10"/>',
      details: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6 8-6s8 2 8 6"/>',
      logs: '<path d="M4 5h16M4 10h16M4 15h10M4 20h7"/>',
      commands: '<polyline points="4 7 9 12 4 17"/><path d="M12 17h8"/>',
      rider: '<path d="M4 12h16M4 12l4-4M4 12l4 4"/><path d="M20 6v12"/>',
      xssrays: '<path d="M12 2l2.5 6.5L21 9l-5 4 1.8 7L12 16l-5.8 4L8 13 3 9l6.5-.5z"/>',
      network: '<circle cx="5" cy="5" r="2"/><circle cx="19" cy="5" r="2"/><circle cx="12" cy="19" r="2"/><path d="M5 7v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7M12 14v3"/>'
    }[n] || "";
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + "</svg>";
  }
  function renderTabs() {
    var tabs = [{ id: "overview", label: "Getting Started" }];
    if (state.selected) {
      tabs.push({ id: "details", label: "Details" }, { id: "logs", label: "Logs" }, { id: "commands", label: "Commands" },
                { id: "rider", label: "Rider" }, { id: "xssrays", label: "XssRays" }, { id: "network", label: "Network" });
    }
    var nav = $("#tabs"); nav.innerHTML = "";
    tabs.forEach(function (t) {
      var tab = el("div", { class: "tab" + (state.activeTab === t.id ? " active" : ""), html: ICON(t.id) + "<span>" + esc(t.label) + "</span>" });
      tab.addEventListener("click", function () { state.activeTab = t.id; renderTabs(); renderView(); });
      nav.appendChild(tab);
    });
  }

  function renderView() {
    var v = $("#view"); v.innerHTML = "";
    if (state.activeTab === "overview" || !state.selected) { if (!state.selected) state.activeTab = "overview"; return renderOverview(v); }
    ({ details: renderDetails, logs: renderLogs, commands: renderCommands, rider: renderRider, xssrays: renderXssRays, network: renderNetwork }[state.activeTab] || renderOverview)(v);
  }

  // ---- overview ---------------------------------------------------------
  function renderOverview(v) {
    var hookUrl = window.location.origin + "/hook.js";
    v.appendChild(el("div", { class: "hero" }, [
      el("div", { class: "badge-tag", text: "Web Browser Penetration Testing" }),
      el("h1", { text: "Welcome to Security77 No Escape" }),
      el("p", { text: "Konsol pengujian penetrasi berbasis peramban. Begitu peramban target ter-‘hook’, ia jadi pijakan untuk pengintaian, rekayasa sosial, pemetaan jaringan internal, dan eksploitasi — dari dalam konteks peramban." }),
      el("div", { class: "kpis" }, [
        kpi(state.online.length, "Online hooks"), kpi(state.offline.length, "Offline hooks"),
        kpi(state.online.length + state.offline.length, "Total hooks")
      ])
    ]));
    v.appendChild(el("div", { class: "card" }, [
      el("h2", { text: "Hook a browser" }),
      el("div", { class: "card-body" }, [
        el("div", { class: "steps" }, [
          step(1, "Serve the hook", "Arahkan target ke halaman demo bawaan atau sisipkan hook.js lewat celah XSS."),
          step(2, "Wait for callback", "Peramban ter-hook muncul di panel kiri (online/offline)."),
          step(3, "Operate & exploit", "Pilih peramban lalu jalankan modul: recon, social engineering, jaringan, eksploitasi.")
        ]),
        el("div", { style: "margin-top:16px" }, [
          el("div", { style: "font-size:12px;color:var(--muted);margin-bottom:6px", text: "Default hook URL (sesuaikan konfigurasi):" }),
          el("div", { class: "code", text: hookUrl }),
          el("div", { style: "margin-top:10px" }, [
            el("a", { class: "btn btn-ghost btn-sm", href: "/demos/basic.html", target: "_blank", text: "Open basic demo page" }), document.createTextNode(" "),
            el("a", { class: "btn btn-ghost btn-sm", href: "/demos/butcher/index.html", target: "_blank", text: "Open advanced demo page" })
          ])
        ])
      ])
    ]));
  }
  function kpi(n, k) { return el("div", { class: "kpi" }, [el("div", { class: "n", text: String(n) }), el("div", { class: "k", text: k })]); }
  function step(n, t, d) { return el("div", { class: "step" }, [el("div", { class: "num", text: String(n) }), el("div", {}, [el("div", { class: "t", text: t }), el("div", { class: "d", text: d })])]); }

  // ---- details ----------------------------------------------------------
  function renderDetails(v) {
    var b = state.selectedInfo || {};
    var rows = [["Session", b.session], ["IP address", b.ip], ["Browser", (b.name || "") + " " + (b.version || "")], ["Platform", b.platform],
      ["Operating system", (b.os || "") + " " + (b.os_version || "")], ["Hardware", b.hardware], ["Domain", b.domain], ["Page URI", b.page_uri],
      ["Port", b.port], ["Location", [b.city, b.country].filter(Boolean).join(", ")], ["First seen", b.firstseen], ["Last seen", b.lastseen]];
    var kv = el("div", { class: "kv" });
    rows.forEach(function (r) { kv.appendChild(el("div", { class: "r" }, [el("div", { text: r[0] }), el("div", { text: (r[1] == null || r[1] === "") ? "—" : String(r[1]) })])); });
    v.appendChild(el("div", { class: "card" }, [
      el("h2", {}, [document.createTextNode("Hooked Browser — "), el("span", { class: "badge-tag", text: flag(b.country_code) + " " + (b.ip || "") })]),
      el("div", { style: "padding:4px 0" }, [kv])
    ]));
    v.appendChild(el("div", { style: "margin-top:4px" }, [el("button", { class: "btn btn-ghost btn-sm", onclick: function () { deleteBrowser(b.session); } }, ["Remove hooked browser"])]));
  }
  function deleteBrowser(session) {
    api("/hooks/" + encodeURIComponent(session) + "/delete").then(function () {
      toast("Hooked browser removed.", "ok");
      if (state.selected === session) { state.selected = null; state.selectedInfo = null; state.activeTab = "overview"; renderTabs(); renderView(); }
      refreshHooks();
    }).catch(function () { toast("Failed to remove browser.", "err"); });
  }

  // ---- logs -------------------------------------------------------------
  function renderLogs(v) {
    v.appendChild(el("div", { class: "loading", text: "Loading logs…" }));
    api("/logs/" + encodeURIComponent(state.selected)).then(function (d) {
      v.innerHTML = "";
      var logs = (d && d.logs) || [];
      if (!logs.length) { v.appendChild(el("div", { class: "empty-hint", text: "No log entries for this browser yet." })); return; }
      v.appendChild(el("div", { class: "card", style: "padding:0;overflow:auto" }, [
        el("table", { class: "grid" }, [
          el("thead", {}, [el("tr", {}, [th("Date"), th("Type"), th("Event")])]),
          el("tbody", {}, logs.slice().reverse().map(function (l) { return el("tr", {}, [td(l.date), td(l.logtype), td(l.event)]); }))
        ])
      ]));
    }).catch(function () { v.innerHTML = ""; v.appendChild(el("div", { class: "empty-hint", text: "No log entries for this browser yet." })); });
  }
  function th(t) { return el("th", { text: t }); }
  function td(t) { return el("td", { text: t == null ? "" : String(t) }); }

  // ====================== COMMANDS (module tree) ========================
  function renderCommands(v) {
    var layout = el("div", { class: "cmd-layout" });
    var treeCol = el("div", { class: "panel-col" }, [
      el("div", { class: "col-head", text: "Module Tree" }),
      el("div", { class: "col-sub" }, [el("input", { type: "text", id: "mod-filter", placeholder: "Search modules…" })]),
      el("div", { class: "col-body", id: "mod-tree" }, [el("div", { class: "loading", text: "Loading…" })])
    ]);
    var histCol = el("div", { class: "panel-col" }, [
      el("div", { class: "col-head", text: "Module Results History" }),
      el("div", { class: "col-body", id: "mod-history" }, [el("div", { class: "empty-hint", text: "Select a module to see executed commands." })])
    ]);
    var detCol = el("div", { class: "panel-col grow" }, [
      el("div", { class: "col-head", id: "mod-det-head", text: "Module" }),
      el("div", { class: "col-body", id: "mod-detail" }, [el("div", { class: "empty-hint", text: "Select a command module to configure and execute it against this browser." })])
    ]);
    layout.appendChild(treeCol); layout.appendChild(histCol); layout.appendChild(detCol);
    v.appendChild(layout);

    var treeP = state.tree ? Promise.resolve(state.tree) : uiGet("/modules/select/commandmodules/tree.json?zombie_session=" + encodeURIComponent(state.selected)).then(function (t) { state.tree = t; return t; });
    treeP.then(function () { renderTree(state.treeFilter); }).catch(function () { $("#mod-tree").innerHTML = ""; $("#mod-tree").appendChild(el("div", { class: "empty-hint", text: "Could not load module tree." })); });
    $("#mod-filter").addEventListener("input", function (e) { state.treeFilter = e.target.value.toLowerCase(); renderTree(state.treeFilter); });
  }

  function nodeMatches(node, q) {
    if (!q) return true;
    if (node.leaf) return (node.text || "").toLowerCase().indexOf(q) !== -1;
    return (node.children || []).some(function (c) { return nodeMatches(c, q); });
  }
  function renderTreeNodes(nodes, q, depth) {
    var frag = document.createDocumentFragment();
    (nodes || []).forEach(function (node) {
      if (!nodeMatches(node, q)) return;
      if (node.leaf) {
        var dot = el("span", { class: "traffic", title: statusTitle(node.status), style: "background:" + statusColor(node.status) });
        var item = el("div", { class: "mod-item" + (state.curModuleId === node.id ? " active" : ""), style: "padding-left:" + (10 + depth * 12) + "px" }, [dot, document.createTextNode(node.text || ("#" + node.id))]);
        item.addEventListener("click", function () {
          state.curModuleId = node.id; state.curModuleName = node.text;
          document.querySelectorAll("#mod-tree .mod-item.active").forEach(function (x) { x.classList.remove("active"); });
          item.classList.add("active");
          openModule(node.id, node.text); loadHistory(node.id);
        });
        frag.appendChild(item);
      } else {
        var open = !!q || depth === 0 && false;
        var head = el("div", { class: "cat-h", style: "padding-left:" + (8 + depth * 12) + "px", html: '<svg class="chev" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 6 15 12 9 18"/></svg>' });
        head.appendChild(document.createTextNode(node.text || ""));
        var kids = el("div", { class: "cat-items" }, [renderTreeNodes(node.children, q, depth + 1)]);
        var cat = el("div", { class: "cat" + (open ? " open" : "") }, [head, kids]);
        head.addEventListener("click", function () { cat.classList.toggle("open"); });
        frag.appendChild(cat);
      }
    });
    return frag;
  }
  function renderTree(q) {
    var host = $("#mod-tree"); if (!host) return;
    host.innerHTML = "";
    var frag = renderTreeNodes(state.tree, q, 0);
    if (!frag.childNodes.length) host.appendChild(el("div", { class: "empty-hint", text: "No modules match." }));
    else host.appendChild(frag);
  }

  function openModule(id, name) {
    $("#mod-det-head").textContent = name || "Module";
    var host = $("#mod-detail"); host.innerHTML = '<div class="loading">Loading module…</div>';
    api("/modules/" + id).then(function (def) { renderModuleDetail(id, name, def); })
      .catch(function () { host.innerHTML = '<div class="empty-hint">Could not load module definition.</div>'; });
  }

  function renderModuleDetail(id, name, def) {
    var host = $("#mod-detail"); host.innerHTML = "";
    if (def.description) host.appendChild(el("div", { class: "mod-desc", html: esc(def.description) }));
    var cd = catDesc(Array.isArray(def.category) ? def.category.join(" ") : def.category);
    if (cd) host.appendChild(el("div", { class: "hint", style: "margin:-8px 0 14px", text: cd }));

    var opts = Array.isArray(def.options) ? def.options : [];
    var inputs = {};
    opts.forEach(function (o) {
      if (!o.name) return;
      var row = el("div", { class: "opt-row" });
      row.appendChild(el("label", { text: o.ui_label || o.name }));
      var input;
      if (Array.isArray(o.value)) input = el("select", {}, o.value.map(function (x) { return el("option", { value: x, text: x }); }));
      else if (o.type === "checkbox" || typeof o.value === "boolean") { input = el("input", { type: "checkbox" }); if (o.value === true || o.value === "true") input.checked = true; input.style.width = "auto"; }
      else if ((typeof o.value === "string" && o.value.indexOf("\n") !== -1) || o.type === "textarea") { input = el("textarea", { rows: "4" }); input.value = o.value == null ? "" : o.value; }
      else { input = el("input", { type: "text" }); input.value = o.value == null ? "" : o.value; }
      inputs[o.name] = input; row.appendChild(input);
      if (o.description) row.appendChild(el("div", { class: "hint", text: o.description }));
      host.appendChild(row);
    });
    if (!opts.length) host.appendChild(el("div", { class: "hint", style: "margin-bottom:14px", text: "This module takes no parameters." }));

    var execBtn = el("button", { class: "btn btn-primary btn-sm" }, ["Execute"]);
    var statusSpan = el("span", { class: "hint" });
    host.appendChild(el("div", { class: "exec-bar" }, [execBtn, statusSpan]));
    var resultBox = el("div", { class: "result-box", id: "mod-result" });
    host.appendChild(resultBox);

    execBtn.addEventListener("click", function () {
      var payload = {};
      Object.keys(inputs).forEach(function (k) { var i = inputs[k]; payload[k] = i.type === "checkbox" ? (i.checked ? "true" : "false") : i.value; });
      execBtn.disabled = true; execBtn.textContent = "Executing…"; statusSpan.textContent = "";
      apiPost("/modules/" + encodeURIComponent(state.selected) + "/" + id, payload).then(function (r) {
        execBtn.disabled = false; execBtn.textContent = "Execute";
        if (r && String(r.success) === "true") {
          toast("Module fired (command #" + r.command_id + ").", "ok");
          statusSpan.textContent = "Fired · command #" + r.command_id;
          loadHistory(id);
          if (r.command_id && r.command_id !== "not_available") pollResult(id, r.command_id, resultBox);
        } else { toast("Module did not fire.", "err"); statusSpan.textContent = "Failed to fire."; }
      }).catch(function () { execBtn.disabled = false; execBtn.textContent = "Execute"; toast("Execution error.", "err"); statusSpan.textContent = "Execution error."; });
    });
  }

  function loadHistory(moduleId) {
    var host = $("#mod-history"); if (!host) return;
    host.innerHTML = '<div class="loading">Loading…</div>';
    uiGet("/modules/commandmodule/commands.json?zombie_session=" + encodeURIComponent(state.selected) + "&command_module_id=" + moduleId + "&nonce=" + encodeURIComponent(nonce()))
      .then(function (d) {
        host.innerHTML = "";
        var cmds = (d && d.commands) || [];
        if (!cmds.length) { host.appendChild(el("div", { class: "empty-hint", text: "No commands executed yet. Configure options and press Execute." })); return; }
        var tbl = el("table", { class: "grid" }, [
          el("thead", {}, [el("tr", {}, [th("id"), th("date"), th("label")])]),
          el("tbody", {}, cmds.map(function (c) {
            var tr = el("tr", { style: "cursor:pointer" }, [td(c.id), td(c.creationdate), td(c.label)]);
            tr.addEventListener("click", function () { showHistoryResult(moduleId, c.object_id); });
            return tr;
          }))
        ]);
        host.appendChild(tbl);
      }).catch(function () { host.innerHTML = ""; host.appendChild(el("div", { class: "empty-hint", text: "No history available." })); });
  }

  function showHistoryResult(moduleId, commandObjectId) {
    var box = $("#mod-result"); if (!box) return;
    box.innerHTML = '<div class="hint">Loading result…</div>';
    api("/modules/" + encodeURIComponent(state.selected) + "/" + moduleId + "/" + commandObjectId).then(function (res) {
      renderResult(box, res, moduleId, commandObjectId);
    }).catch(function () { box.innerHTML = '<div class="hint">No result for this command yet.</div>'; });
  }

  function renderResult(box, res, moduleId, commandObjectId) {
    var keys = res ? Object.keys(res) : [];
    box.innerHTML = "";
    var bar = el("div", { style: "display:flex;align-items:center;gap:10px;margin-bottom:6px" }, [
      el("div", { style: "font-size:12px;color:var(--muted)", text: "Command results" })
    ]);
    if (commandObjectId) bar.appendChild(el("button", { class: "btn btn-ghost btn-sm", onclick: function () { reexecute(commandObjectId, moduleId); } }, ["Re-execute command"]));
    box.appendChild(bar);
    if (!keys.length) { box.appendChild(el("div", { class: "hint", text: "No result returned yet." })); return; }
    var out = keys.map(function (k) { var r = res[k], data = r.data; try { data = JSON.stringify(JSON.parse(r.data), null, 2); } catch (e) {} return "[" + r.date + "]\n" + data; }).join("\n\n");
    box.appendChild(el("pre", { text: out }));
  }

  function pollResult(moduleId, cmdId, box) {
    box.innerHTML = '<div class="hint">Waiting for result…</div>';
    var tries = 0;
    (function loop() {
      tries++;
      api("/modules/" + encodeURIComponent(state.selected) + "/" + moduleId + "/" + cmdId).then(function (res) {
        if (res && Object.keys(res).length) renderResult(box, res, moduleId, cmdId);
        else if (tries < 12) setTimeout(loop, 2500);
        else box.innerHTML = '<div class="hint">No result returned yet. Check the Logs tab later.</div>';
      }).catch(function () { if (tries < 12) setTimeout(loop, 2500); else box.innerHTML = '<div class="hint">No result returned.</div>'; });
    })();
  }

  function reexecute(commandObjectId, moduleId) {
    uiPostForm("/modules/commandmodule/reexecute", { command_id: commandObjectId, nonce: nonce() }).then(function () {
      toast("Re-queued command #" + commandObjectId + ".", "ok"); loadHistory(moduleId);
    }).catch(function () { toast("Re-execute failed.", "err"); });
  }

  // ====================== RIDER (request forging) =======================
  function renderRider(v) {
    var tpl = "GET / HTTP/1.1\nHost: " + ((state.selectedInfo && state.selectedInfo.domain) || "target.local") + "\n\n";
    v.appendChild(el("div", { class: "card" }, [
      el("h2", { text: "Forge a request (via the hooked browser)" }),
      el("div", { class: "card-body" }, [
        el("div", { class: "opt-row" }, [el("label", { text: "Protocol" }), selOf(["http", "https"], "rider-proto")]),
        el("div", { class: "opt-row" }, [el("label", { text: "Raw request" }), taOf("rider-raw", tpl, 8)]),
        el("div", { class: "exec-bar" }, [el("button", { class: "btn btn-primary btn-sm", id: "rider-send" }, ["Send request"]), el("span", { class: "hint", id: "rider-status" })])
      ])
    ]));
    var histWrap = el("div", { class: "card", style: "padding:0;overflow:auto" }, [el("div", { id: "rider-hist" }, [el("div", { class: "empty-hint", text: "Loading history…" })])]);
    v.appendChild(el("div", { class: "card-head-strip", text: "Request history" }));
    v.appendChild(histWrap);

    $("#rider-send").addEventListener("click", function () {
      var btn = this; btn.disabled = true; btn.textContent = "Sending…";
      apiPostForm("/requester/send/" + encodeURIComponent(state.selected), { proto: $("#rider-proto").value, raw_request: $("#rider-raw").value })
        .then(function () { $("#rider-status").textContent = "Queued."; toast("Request queued to the hooked browser.", "ok"); btn.disabled = false; btn.textContent = "Send request"; loadRiderHistory(); })
        .catch(function () { $("#rider-status").textContent = "Failed (check request syntax)."; toast("Request failed.", "err"); btn.disabled = false; btn.textContent = "Send request"; });
    });
    loadRiderHistory();
  }
  function loadRiderHistory() {
    var host = $("#rider-hist"); if (!host) return;
    api("/requester/requests/" + encodeURIComponent(state.selected)).then(function (d) {
      host.innerHTML = "";
      var reqs = (d && d.requests) || [];
      if (!reqs.length) { host.appendChild(el("div", { class: "empty-hint", text: "No requests sent yet." })); return; }
      host.appendChild(el("table", { class: "grid" }, [
        el("thead", {}, [el("tr", {}, [th("id"), th("method"), th("host"), th("path"), th("status")])]),
        el("tbody", {}, reqs.slice().reverse().map(function (r) {
          var tr = el("tr", { style: "cursor:pointer" }, [td(r.id), td(r.method), td(r.domain), td(r.path), td((r.response_status_code || "") + " " + (r.response_status_text || ""))]);
          tr.addEventListener("click", function () { showRiderResponse(r.id); });
          return tr;
        }))
      ]));
    }).catch(function () { host.innerHTML = ""; host.appendChild(el("div", { class: "empty-hint", text: "No request history." })); });
  }
  function showRiderResponse(id) {
    api("/requester/response/" + id).then(function (d) {
      var r = (d && d.result) || d || {};
      var text = typeof r === "string" ? r : JSON.stringify(r, null, 2);
      var ov = el("div", { class: "result-box", style: "margin:12px 16px" }, [el("div", { style: "font-size:12px;color:var(--muted);margin-bottom:6px", text: "Response for request #" + id }), el("pre", { text: text })]);
      var host = $("#rider-hist"); host.insertBefore(ov, host.firstChild);
    }).catch(function () { toast("Could not load response.", "err"); });
  }

  // ====================== XSSRAYS ======================================
  function renderXssRays(v) {
    v.appendChild(el("div", { class: "card" }, [
      el("h2", { text: "XssRays — scan the hooked page for XSS" }),
      el("div", { class: "card-body" }, [
        el("div", { class: "opt-row" }, [el("label", { text: "Cross-origin" }), (function () { var c = el("input", { type: "checkbox", id: "xr-cross" }); c.style.width = "auto"; return c; })()]),
        el("div", { class: "opt-row" }, [el("label", { text: "Clean-up timeout (ms)" }), (function () { var i = el("input", { type: "text", id: "xr-timeout" }); i.value = "2000"; return i; })()]),
        el("div", { class: "exec-bar" }, [el("button", { class: "btn btn-primary btn-sm", id: "xr-start" }, ["Start scan"]), el("span", { class: "hint", id: "xr-status" })])
      ])
    ]));
    v.appendChild(el("div", { class: "card-head-strip", text: "Findings" }));
    v.appendChild(el("div", { class: "card", style: "padding:0;overflow:auto" }, [el("div", { id: "xr-rays" }, [el("div", { class: "empty-hint", text: "Loading…" })])]));
    $("#xr-start").addEventListener("click", function () {
      var btn = this; btn.disabled = true; btn.textContent = "Starting…";
      apiPostForm("/xssrays/scan/" + encodeURIComponent(state.selected), { cross_origin: $("#xr-cross").checked ? "true" : "false", clean_timeout: $("#xr-timeout").value })
        .then(function () { $("#xr-status").textContent = "Scan started."; toast("XssRays scan started.", "ok"); btn.disabled = false; btn.textContent = "Start scan"; setTimeout(loadRays, 1500); })
        .catch(function () { $("#xr-status").textContent = "Failed to start."; toast("Could not start scan.", "err"); btn.disabled = false; btn.textContent = "Start scan"; });
    });
    loadRays();
  }
  function loadRays() {
    var host = $("#xr-rays"); if (!host) return;
    api("/xssrays/rays/" + encodeURIComponent(state.selected)).then(function (d) {
      host.innerHTML = "";
      var rays = (d && (d.rays || d.details)) || [];
      if (!rays || !rays.length) { host.appendChild(el("div", { class: "empty-hint", text: "No XSS vulnerabilities found yet." })); return; }
      renderGenericTable(host, rays);
    }).catch(function () { host.innerHTML = ""; host.appendChild(el("div", { class: "empty-hint", text: "No findings." })); });
  }

  // ====================== NETWORK ======================================
  function renderNetwork(v) {
    v.appendChild(el("div", { class: "card-head-strip", text: "Discovered hosts" }));
    v.appendChild(el("div", { class: "card", style: "padding:0;overflow:auto" }, [el("div", { id: "net-hosts" }, [el("div", { class: "loading", text: "Loading…" })])]));
    v.appendChild(el("div", { class: "card-head-strip", text: "Discovered services" }));
    v.appendChild(el("div", { class: "card", style: "padding:0;overflow:auto" }, [el("div", { id: "net-svcs" }, [el("div", { class: "loading", text: "Loading…" })])]));
    v.appendChild(el("div", { class: "hint", style: "margin-top:10px", text: "Tip: run modules under the Network category (port scan, ping sweep, LAN identification) from the Commands tab to populate this view." }));
    api("/network/hosts/" + encodeURIComponent(state.selected)).then(function (d) { fillNet("net-hosts", (d && d.hosts) || [], "No hosts discovered yet."); }).catch(function () { fillNet("net-hosts", [], "No hosts discovered yet."); });
    api("/network/services/" + encodeURIComponent(state.selected)).then(function (d) { fillNet("net-svcs", (d && d.services) || [], "No services discovered yet."); }).catch(function () { fillNet("net-svcs", [], "No services discovered yet."); });
  }
  function fillNet(id, rows, emptyMsg) {
    var host = document.getElementById(id); if (!host) return;
    host.innerHTML = "";
    if (!rows.length) { host.appendChild(el("div", { class: "empty-hint", text: emptyMsg })); return; }
    renderGenericTable(host, rows);
  }
  function renderGenericTable(host, rows) {
    var cols = [];
    rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (cols.indexOf(k) === -1) cols.push(k); }); });
    host.appendChild(el("table", { class: "grid" }, [
      el("thead", {}, [el("tr", {}, cols.map(function (c) { return th(c); }))]),
      el("tbody", {}, rows.map(function (r) { return el("tr", {}, cols.map(function (c) { var val = r[c]; if (val && typeof val === "object") val = JSON.stringify(val); return td(val); })); }))
    ]));
  }

  // ---- misc UI helpers --------------------------------------------------
  function selOf(opts, id) { return el("select", { id: id }, opts.map(function (o) { return el("option", { value: o, text: o }); })); }
  function taOf(id, val, rows) { var t = el("textarea", { id: id, rows: String(rows || 4) }); t.value = val || ""; return t; }

  // ---- logout -----------------------------------------------------------
  function logout() {
    var body = new URLSearchParams(); body.set("nonce", nonce());
    fetch(BASE + "/authentication/logout", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: body.toString() })
      .then(function () { window.location.href = BASE + "/authentication"; })
      .catch(function () { window.location.href = BASE + "/authentication"; });
  }

  // ---- boot -------------------------------------------------------------
  function boot() {
    $("#logout-btn").addEventListener("click", logout);
    $("#refresh-btn").addEventListener("click", refreshHooks);
    $("#hb-filter").addEventListener("input", function (e) { state.filter = e.target.value.toLowerCase(); renderHookList(); });
    renderTabs(); renderView();
    getToken().then(function () { refreshHooks(); setInterval(refreshHooks, POLL_MS); })
      .catch(function () { toast("Session expired. Please sign in again.", "err"); setTimeout(function () { window.location.href = BASE + "/authentication"; }, 1200); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
