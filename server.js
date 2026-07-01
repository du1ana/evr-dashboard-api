const express = require('express');
const hostRoutes = require('./routes/hosts');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.use('/api', hostRoutes);

app.listen(PORT, () => {
  console.log(`Evernode API on http://localhost:${PORT}`);
  console.log('Routes:');
  console.log('  GET /api/hosts           - all hosts');
  console.log('  GET /api/hosts/:address  - single host');
  console.log('  GET /api/stats           - summary stats');
});
