require('dotenv').config();
const env = require('./config/env');
const { connectDB } = require('./config/db');
const app = require('./app');
const { User } = require('./models/User');

async function start() {
  await connectDB();

  if (env.autoSeed) {
    try {
      const count = await User.countDocuments();
      if (count === 0) {
        const { seedDatabase } = require('./seed/seed');
        await seedDatabase({ skipConnect: true, withBenchmarkFlow: true });
        console.log('Auto-seeded initial database.');
      }
    } catch (err) {
      // Seed module may not exist in early phases or if already populated
      if (err.code !== 'MODULE_NOT_FOUND') {
        console.warn('Auto-seed note:', err.message);
      }
    }
  }

  app.listen(env.port, () => {
    console.log(`Order-to-Audit server listening on port ${env.port}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
