import "./style.css";
import { Game } from "./game.js";

const canvas = document.querySelector("#game");

async function boot() {
  const game = new Game(canvas);
  window.addEventListener("error", (event) => {
    console.error("Runtime error:", event.error || event.message);
  });
  try {
    await game.init();
  } catch (error) {
    console.error(error);
    const status = document.querySelector("#loading-status");
    if (status) {
      status.textContent = "Could not boot the skyline. Reload to try again.";
    }
  }
}

boot();
