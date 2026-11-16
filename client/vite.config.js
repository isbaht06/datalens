import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // strictPort keeps the dev URL fixed so it always matches CLIENT_ORIGIN on the server.
  server: { port: 5173, strictPort: true },
});
