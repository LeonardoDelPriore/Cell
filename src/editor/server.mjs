import http from "node:http";
import fs from "node:fs/promises";
const examples = new URL("../../examples/", import.meta.url);
const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/editor.css", ["editor.css", "text/css"]],
  ["/editor.mjs", ["editor.mjs", "text/javascript"]],
  ["/cell-logo.svg", ["../../assets/logo.svg", "image/svg+xml"]],
]);

function reply(response, data, status = 200) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(data));
}

const host = "127.0.0.1";
const port = Number(process.argv[2] ?? 4174);
const server = http.createServer(async (request, response) => {
  try {
    const expectedHost = host + ":" + server.address().port;
    if (request.headers.host !== expectedHost || (request.headers.origin && request.headers.origin !== "http://" + expectedHost)) {
      return reply(response, { error: "Origine non ammessa." }, 403);
    }
    const url = new URL(request.url, "http://" + expectedHost);
    if (request.method === "GET" && assets.has(url.pathname)) {
      const [file, type] = assets.get(url.pathname);
      response.writeHead(200, {
        "Content-Type": type + "; charset=utf-8",
        "Content-Security-Policy": "default-src 'self'; connect-src 'self' http: https:; style-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'",
        "X-Content-Type-Options": "nosniff",
      });
      return response.end(await fs.readFile(new URL(file, import.meta.url)));
    }
    if (request.method === "GET" && url.pathname === "/api/examples") {
      const list = (await fs.readdir(examples, { withFileTypes: true }))
        .filter((entry) => entry.isFile() && entry.name.endsWith(".cell")).map((entry) => entry.name).sort();
      const name = url.searchParams.get("name");
      if (!name) return reply(response, list);
      if (!list.includes(name)) return reply(response, { error: "Esempio non trovato." }, 404);
      return reply(response, { source: await fs.readFile(new URL(encodeURIComponent(name), examples), "utf8") });
    }
    return reply(response, { error: "Risorsa non trovata." }, 404);
  } catch (error) {
    return reply(response, { error: error.message }, 400);
  }
});
server.listen(port, host, () => process.stdout.write("Editor Cell: http://" + host + ":" + server.address().port + "\n"));
