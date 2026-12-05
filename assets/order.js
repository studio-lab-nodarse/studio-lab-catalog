/* Studio Lab — captura fiable de pedidos.
   Intercepta los "sinks" de pedido (mailto / WhatsApp) y los envía por
   formulario-a-email (FormSubmit), directo al correo de Studio Lab.
   4 dic 2026: si FormSubmit falla, ya NO se abre el mailto solo: el iPhone lo bloquea
   ("This website has been blocked from automatically composing an email") porque
   pasaron segundos desde el toque. Ahora: reintenta una vez y, si sigue fallando,
   muestra un panel con un botón que el cliente toca para abrir su correo con el
   pedido ya escrito (un toque directo sí lo permite el iPhone), copiar el pedido o
   reintentar. Nunca se pierde un pedido.
   4 dic 2026 (2): copia al cliente. Si el cliente pone su correo (catálogo: campo
   "Tu correo"; tiendas: #mpMail), FormSubmit le manda una copia del pedido (_cc) y
   el correo queda como reply-to. El catálogo recuerda el correo en localStorage.
   (_autoresponse de FormSubmit se probó y no llega; _cc sí.) */
(function () {
  var ENDPOINT = "https://formsubmit.co/ajax/jesusnodarse1823@gmail.com";
  var TIMEOUT = 45000;   // FormSubmit tarda 10-30 s a veces
  var enviando = false;
  var KEY_MAIL = "studiolab_email";
  var RE_MAIL = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]{2,}$/;
  function correoCliente() {
    var ids = ["mpMail", "__sl_email"];
    for (var i = 0; i < ids.length; i++) {
      var n = document.getElementById(ids[i]);
      var v = n && n.value ? n.value.trim() : "";
      if (v && RE_MAIL.test(v)) return v;
    }
    return "";
  }
  // Catálogo (index.html): agrega el campo "Tu correo" debajo de las notas del pedido.
  function campoCorreo() {
    var notas = document.getElementById("cart-notes");
    if (!notas || document.getElementById("__sl_email")) return;
    var cont = notas.parentNode;
    var div = document.createElement("div");
    div.className = "cart-global-notes";
    div.style.marginTop = "10px";
    var lab = document.createElement("label");
    lab.setAttribute("for", "__sl_email");
    lab.innerHTML = 'Tu correo · Your email <span style="font-weight:400;text-transform:none">' +
      '(te llega una copia del pedido · you get a copy of the order)</span>';
    var inp = document.createElement("input");
    inp.id = "__sl_email"; inp.type = "email"; inp.autocomplete = "email";
    inp.placeholder = "tu@correo.com";
    inp.style.cssText = "width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #ccc;" +
      "border-radius:8px;font:15px system-ui,-apple-system,sans-serif;margin-top:4px;";
    try { inp.value = localStorage.getItem(KEY_MAIL) || ""; } catch (e) {}
    inp.addEventListener("input", function () {
      try { localStorage.setItem(KEY_MAIL, inp.value.trim()); } catch (e) {}
    });
    div.appendChild(lab); div.appendChild(inp);
    cont.parentNode.insertBefore(div, cont.nextSibling);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", campoCorreo);
  else campoCorreo();
  function parse(url) {
    var subject = "Pedido — Studio Lab", body = "", to = "jesusnodarse1823@gmail.com", wa = url.indexOf("wa.me") > -1;
    try {
      if (url.indexOf("mailto:") === 0) {
        var q = url.indexOf("?") > -1 ? url.slice(url.indexOf("?") + 1) : "";
        to = decodeURIComponent(url.slice(7, url.indexOf("?") > -1 ? url.indexOf("?") : undefined)) || to;
        var p = new URLSearchParams(q);
        subject = p.get("subject") || subject;
        body = p.get("body") || "";
      } else {
        body = new URL(url).searchParams.get("text") || "";
        subject = "Pedido — Studio Lab (WhatsApp)";
      }
    } catch (e) {}
    return { subject: subject, body: body, to: to, wa: wa };
  }
  function quitar(id) { var n = document.getElementById(id); if (n && n.parentNode) n.parentNode.removeChild(n); }
  function toast(msg, kind) {
    var t = document.getElementById("__sl_toast") || document.createElement("div");
    t.id = "__sl_toast";
    t.textContent = msg;
    t.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;" +
      "max-width:90vw;padding:12px 18px;border-radius:12px;font:14px/1.4 system-ui,-apple-system,sans-serif;" +
      "color:#fff;box-shadow:0 8px 30px rgba(0,0,0,.35);background:" +
      (kind === "ok" ? "#15803d" : kind === "err" ? "#b91c1c" : "#111827");
    if (!t.parentNode) document.body.appendChild(t);
    if (kind) setTimeout(function () { quitar("__sl_toast"); }, 6000);
  }
  function post(payload) {
    var request = fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload)
    }).then(function (r) { if (!r.ok) throw new Error("http"); return r.json(); })
      .then(function (d) {
        if (d && (d.success === "true" || d.success === true)) return d;
        throw new Error("pending");
      });
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(new Error("timeout")); }, TIMEOUT);
      request.then(
        function (d) { clearTimeout(timer); resolve(d); },
        function (e) { clearTimeout(timer); reject(e); }
      );
    });
  }
  function postConReintento(payload) {
    return post(payload).catch(function (e) {
      if (e && e.message === "timeout") throw e;          // ya esperamos bastante
      return new Promise(function (r) { setTimeout(r, 2000); }).then(function () { return post(payload); });
    });
  }
  function boton(texto, fondo, color) {
    var b = document.createElement("a");
    b.textContent = texto;
    b.style.cssText = "display:block;margin:10px 0 0;padding:14px 16px;border-radius:12px;text-align:center;" +
      "text-decoration:none;font:600 16px/1.3 system-ui,-apple-system,sans-serif;cursor:pointer;" +
      "background:" + fondo + ";color:" + color + ";";
    return b;
  }
  // Panel cuando el envío automático falla: todo lo que hay aquí funciona con el toque del cliente.
  function panelManual(url, o) {
    quitar("__sl_toast"); quitar("__sl_manual");
    var fondo = document.createElement("div");
    fondo.id = "__sl_manual";
    fondo.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.55);display:flex;" +
      "align-items:center;justify-content:center;padding:16px;";
    var caja = document.createElement("div");
    caja.style.cssText = "background:#fff;color:#111;max-width:420px;width:100%;border-radius:16px;padding:20px;" +
      "font:15px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.4);";
    var h = document.createElement("div");
    h.textContent = "Tu pedido aún no se ha enviado · Your order hasn't been sent yet";
    h.style.cssText = "font-weight:700;font-size:17px;margin-bottom:6px;";
    var p = document.createElement("div");
    p.textContent = "Toca el botón azul: se abre tu correo con el pedido ya escrito, solo dale a Enviar. " +
      "Tap the blue button: your email opens with the order already written, just press Send.";
    caja.appendChild(h); caja.appendChild(p);
    var mail = boton("📧 Enviar pedido por correo · Email order", "#1d4ed8", "#fff");
    mail.href = "mailto:" + o.to + "?subject=" + encodeURIComponent(o.subject) + "&body=" + encodeURIComponent(o.body);
    mail.addEventListener("click", function () { setTimeout(function () { quitar("__sl_manual"); }, 800); });
    var copiar = boton("📋 Copiar pedido · Copy order", "#e5e7eb", "#111");
    copiar.addEventListener("click", function (ev) {
      ev.preventDefault();
      var texto = o.subject + "\n\n" + o.body;
      var ok = function () { copiar.textContent = "✓ Copiado · Copied — pégalo en un correo a " + o.to; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(ok, function () {});
      else { var ta = document.createElement("textarea"); ta.value = texto; document.body.appendChild(ta); ta.select();
             try { document.execCommand("copy"); ok(); } catch (e) {} document.body.removeChild(ta); }
    });
    var otra = boton("↻ Intentar de nuevo · Try again", "#e5e7eb", "#111");
    otra.addEventListener("click", function (ev) { ev.preventDefault(); quitar("__sl_manual"); send(url); });
    var cerrar = boton("Cerrar · Close", "transparent", "#6b7280");
    cerrar.addEventListener("click", function (ev) { ev.preventDefault(); quitar("__sl_manual"); });
    caja.appendChild(mail); caja.appendChild(copiar); caja.appendChild(otra); caja.appendChild(cerrar);
    fondo.appendChild(caja);
    document.body.appendChild(fondo);
  }
  function send(url) {
    if (enviando) return;
    enviando = true;
    var o = parse(url);
    var em = correoCliente();
    var datos = { _subject: o.subject, _template: "box", _captcha: "false" };
    if (em) { datos.email = em; datos._cc = em; }
    datos.Pedido = o.body;
    toast("Enviando pedido… · Sending order…");
    return postConReintento(datos)
      .then(function () {
        enviando = false;
        toast(em ? "✓ ¡Pedido enviado! Te llega una copia a " + em + " (si no la ves, mira en spam). · Order sent! A copy is on its way."
                 : "✓ ¡Pedido enviado! Te contactaremos pronto. · Order sent!", "ok");
        if (o.wa) window.open(url, "_blank"); // WhatsApp queda como canal secundario
      })
      .catch(function () {
        enviando = false;
        if (o.wa) {   // WhatsApp: abrir wa.me es una pagina normal, el navegador lo deja
          quitar("__sl_toast");
          if (!window.open(url, "_blank")) window.location.href = url;
          return;
        }
        panelManual(url, o);
      });
  }
  // sink de mailto: el código de la app hace  window.__slp.href = 'mailto:...'
  window.__slp = { set href(v) { send(String(v)); }, get href() { return ""; } };
  // sink de WhatsApp: el código hace  window.__slwa('https://wa.me/...')
  window.__slwa = function (u) { send(String(u)); };
})();
