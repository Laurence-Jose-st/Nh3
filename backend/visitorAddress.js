// Finds the real address of a visitor behind the proxies, for the request limits.
//
// Each proxy adds the address it got the request from at the end of X-Forwarded-For. Everything before that can be
// made up by the visitor, so the addresses are counted from the end:
//   0 = the connection itself, 1 = the last address in X-Forwarded-For, 2 = the one before it, ...
// TRUST_PROXY_HOPS is the position of the visitor when somebody opens the onrender.com address directly. Requests
// through the website pass one proxy more (Vercel). Only Vercel knows PROXY_SECRET, so nobody else can claim that.
const crypto = require('crypto');
const net = require('net');

const HEADER = 'x-proxy-secret'; // also in frontend/vercel.json

function readSettings(env) {
  const problems = [];
  let hops = env.NODE_ENV === 'production' ? 1 : 0;
  if (hops && env.TRUST_PROXY_HOPS) {
    const wanted = Number(env.TRUST_PROXY_HOPS);
    if (Number.isInteger(wanted) && wanted >= 1 && wanted <= 10) hops = wanted;
    else problems.push('TRUST_PROXY_HOPS must be a whole number from 1 to 10. Using 1.');
  }
  let secret = env.PROXY_SECRET || null;
  if (secret && secret.length < 32) {
    secret = null;
    problems.push('PROXY_SECRET must have at least 32 characters. It is not used.');
  }
  return { hops, secret, check: env.PROXY_CHECK === 'true', problems };
}

const sha256 = (value) => crypto.createHash('sha256').update(value).digest();

function hasSecret(req, secret) {
  const given = req.headers[HEADER];
  return Boolean(secret && given) && crypto.timingSafeEqual(sha256(given), sha256(secret));
}

function addressChain(req) {
  const forwarded = (req.headers['x-forwarded-for'] || '').split(',').map((part) => part.trim()).filter(Boolean);
  return [req.socket.remoteAddress, ...forwarded.reverse()];
}

function install(app) {
  const settings = readSettings(process.env);
  const cameThroughVercel = (req) => hasSecret(req, settings.secret);
  settings.problems.forEach((problem) => console.warn(problem));
  app.set('trust proxy', settings.hops);

  app.use((req, res, next) => {
    if (settings.hops && cameThroughVercel(req)) {
      const visitor = addressChain(req)[settings.hops + 1];
      // Everything that reads req.ip (all request limits) then uses this one
      if (net.isIP(visitor || '')) Object.defineProperty(req, 'ip', { value: visitor });
    }
    next();
  });

  // Temporary: shows the position of each address, to find the right TRUST_PROXY_HOPS. Closed unless PROXY_CHECK=true.
  if (settings.check) {
    app.get('/api/proxy-check', (req, res) => {
      const lines = addressChain(req).map((address, i) => `  ${i}: ${net.isIP(address || '') ? address : '(not an address)'}`);
      console.log(`Proxy check, through Vercel: ${cameThroughVercel(req) ? 'yes' : 'no'}, counted as ${req.ip}\n${lines.join('\n')}`);
      res.set('Cache-Control', 'no-store').json({ ok: true, message: 'Look in the log of the backend.' });
    });
  }
}

module.exports = { install, readSettings };
