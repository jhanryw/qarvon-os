// Service worker do Qarvon OS. Não guarda páginas, respostas de API, dados nem credenciais:
// o único arquivo em cache é a tela estática de "sem conexão".
const CACHE = "qarvon-offline-v1";
const OFFLINE = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request(OFFLINE, { cache: "reload" }))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// só navegação, sempre pela rede; sem rede, a tela estática
self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});

self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data.json(); } catch { /* aviso sem conteúdo legível */ }
  event.waitUntil(Promise.all([
    self.registration.showNotification(data.title || "Qarvon OS", { body: data.body || "Há um novo aviso. Toque para abrir.", tag: data.tag, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: data.url } }),
    typeof data.unread === "number" && self.navigator.setAppBadge ? self.navigator.setAppBadge(data.unread).catch(() => {}) : null,
  ]));
});

// Reaproveita uma janela do OS já aberta (nunca uma página pública de formulário/agendamento); senão abre outra.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data && event.notification.data.url;
  const url = new URL(typeof path === "string" && path.startsWith("/") && !path.startsWith("//") ? path : "/notificacoes", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window" }).then((list) => {
    const open = list.find((c) => "navigate" in c && !/^\/(agendar|f)(\/|$)/.test(new URL(c.url).pathname));
    return open ? open.focus().then(() => open.navigate(url)).catch(() => self.clients.openWindow(url)) : self.clients.openWindow(url);
  }));
});
