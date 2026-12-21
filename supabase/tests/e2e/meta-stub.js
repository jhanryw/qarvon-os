// Só testes (NODE_OPTIONS=--require): toda chamada do servidor a graph.facebook.com vai para o Graph simulado. Nada sai para a Meta.
const target = process.env.META_STUB_URL;
if (target) {
  const real = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    return real(url.startsWith("https://graph.facebook.com") ? url.replace("https://graph.facebook.com", target) : input, init);
  };
}
