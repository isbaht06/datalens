import { createApp } from './app.js';
import { config } from './config/env.js';

const app = createApp();

const server = app.listen(config.port, () => {
  console.log(`DataLens API running on http://localhost:${config.port}`);
  console.log(
    `Environment: ${config.nodeEnv} | Client origin: ${config.clientOrigin} | Max upload: ${config.maxUploadMb} MB`
  );
});

// Friendly message for the most common startup problem.
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} is already in use. Close the other process or change PORT in server/.env.`);
  } else {
    console.error('Server failed to start:', err.message);
  }
  process.exit(1);
});

// Stop cleanly on Ctrl+C.
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    console.log(`${signal} received. Shutting down...`);
    server.close(() => process.exit(0));
  });
}