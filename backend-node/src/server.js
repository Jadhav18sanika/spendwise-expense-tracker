import { createApp } from './app.js';
import { config } from './config.js';
import { prisma } from './db/prisma.js';

const app = createApp();

const server = app.listen(config.PORT, () => {
  console.log(`backend-node listening on http://localhost:${config.PORT}`);
});

async function shutdown() {
  await prisma.$disconnect();
  server.close(() => process.exit(0));
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
