import { defineConfig } from "vite";

// Relative asset URLs keep the built game portable when it is mounted under a
// sub-path (for example in the project preview) as well as at a domain root.
export default defineConfig(({ command }) => ({
  base: command === "build" ? "./" : "/",
}));
