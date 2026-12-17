import { createApp } from "./app.js";
import { config } from "./config/env.js";
import { connectDatabase, disconnectDatabase } from "./config/database.js";

async function start() {
  // Connect to Atlas first: the API should not accept uploads it cannot save.
  try {
    const connection = await connectDatabase();
    console.log(`MongoDB connected: database "${connection.name}"`);
  } catch (err) {
    console.error(err.message);
    console.error(
      "Check MONGODB_URI in server/.env, the database user and password, and Atlas Network Access.",
    );
    process.exit(1);
  }

  const app = createApp();

  //http requests
  const server = app.listen(config.port, () => {
    console.log(`DataLens API running on http://localhost:${config.port}`);
    console.log(
      `Environment: ${config.nodeEnv} | Client origin: ${config.clientOrigin} | Max upload: ${config.maxUploadMb} MB`,
    );
  });

  // Friendly message for the most common startup problem.
  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(
        `Port ${config.port} is already in use. Close the other process or change PORT in server/.env.`,
      );
    } else {
      console.error("Server failed to start:", err.message);
    }
    process.exit(1);
  });

  // Stop cleanly on Ctrl+C: stop accepting requests, then close the database.
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      console.log(`${signal} received. Shutting down...`);
      server.close((err) => {
        if (err) {
          console.error("HTTP server shutdown failed:", err);
          process.exitCode = 1;
        }

        disconnectDatabase()
          .then(() => {
            process.exit(process.exitCode || 0);
          })
          .catch((dbError) => {
            console.error("Database shutdown failed:", dbError);
            process.exit(1);
          });
      });
    });
  }
}

start();
