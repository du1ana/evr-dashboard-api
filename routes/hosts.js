const { Router } = require('express');
const { getHosts, getCacheAge } = require('../src/registry');

const router = Router();

router.get('/health', (_req, res) => res.json({ status: 'ok' }));

// GET /api/hosts
// Query params: ?country=US  ?domain=example.com  ?minRam=4096
router.get('/hosts', async (req, res) => {
  try {
    let hosts = await getHosts();

    const { country, domain, minRam, minDisk } = req.query;
    if (country)  hosts = hosts.filter(h => h.countryCode?.toUpperCase() === country.toUpperCase());
    if (domain)   hosts = hosts.filter(h => h.domain?.includes(domain));
    if (minRam)   hosts = hosts.filter(h => h.ramMb >= Number(minRam));
    if (minDisk)  hosts = hosts.filter(h => h.diskMb >= Number(minDisk));

    res.json({
      count: hosts.length,
      cacheAgeMs: getCacheAge(),
      hosts,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/hosts/:address
router.get('/hosts/:address', async (req, res) => {
  try {
    const hosts = await getHosts();
    const host = hosts.find(h => h.address === req.params.address);
    if (!host) return res.status(404).json({ error: 'Host not found' });
    res.json(host);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/stats
router.get('/stats', async (req, res) => {
  try {
    const hosts = await getHosts();
    const byCountry = {};
    for (const h of hosts) {
      const cc = h.countryCode || 'UNKNOWN';
      byCountry[cc] = (byCountry[cc] ?? 0) + 1;
    }
    res.json({
      total: hosts.length,
      withDomain: hosts.filter(h => h.domain).length,
      byCountry,
      cacheAgeMs: getCacheAge(),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
