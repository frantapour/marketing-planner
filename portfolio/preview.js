"use strict";
// This entrypoint never loads the live planner, CRM, users, storage or seed files.
const http = require("node:http");
const { timingSafeEqual } = require("node:crypto");
const page = require("./page")(true);
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};
function createPreview(password) {
  if (!password || password.length < 24)
    throw new Error("Configure STAGING_PASSWORD in Railway before starting.");
  const auth = Buffer.from(
    "Basic " + Buffer.from("planner:" + password).toString("base64"),
  );
  return http.createServer((req, res) => {
    const respond = (code, text, extra = {}) => {
      res.writeHead(code, { ...headers, ...extra });
      res.end(text);
    };
    if (!["GET", "HEAD"].includes(req.method))
      return respond(405, "Method not allowed");
    if (req.url === "/healthz") return respond(200, "ok");
    const token = Buffer.from(req.headers.authorization || "");
    if (token.length !== auth.length || !timingSafeEqual(auth, token))
      return respond(401, "Staging sign-in required", {
        "WWW-Authenticate": 'Basic realm="Wetility staging"',
      });
    if (!["/", "/portfolio"].includes(req.url.split("?")[0]))
      return respond(404, "Not found");
    return respond(200, page, { "Content-Type": "text/html; charset=utf-8" });
  });
}
module.exports = createPreview;
if (require.main === module)
  createPreview(process.env.STAGING_PASSWORD).listen(
    +process.env.PORT || 3000,
    "0.0.0.0",
    () => console.log("Portfolio staging ready"),
  );
