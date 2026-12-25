import { defineConfig } from "vite";

// Megu y, para la consola de la TV, la página que se dibuja por encima de todo.
export default defineConfig({
  build: { rollupOptions: { input: ["index.html", "encima.html"] } },
});
