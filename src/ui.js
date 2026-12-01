import { formatNumber } from "./utils.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

export class UI {
  constructor(game) {
    this.game = game;
    this.loading = $("#loading");
    this.loadingBar = $("#loading-bar");
    this.loadingStatus = $("#loading-status");
    this.startScreen = $("#start-screen");
    this.hud = $("#hud");
    this.pauseScreen = $("#pause-screen");
    this.gameoverScreen = $("#gameover-screen");
    this.countdownEl = $("#countdown");
    this.toastEl = $("#toast");
    this.speedFx = $("#speed-fx");
    this.flashEl = $("#flash-fx");
    this.mobileControls = $("#mobile-controls");
    this.soundBtn = $("#sound-btn");
    this.pauseBtn = $("#pause-btn");
    this.startBtn = $("#start-btn");
    this.againBtn = $("#again-btn");
    this.homeBtn = $("#home-btn");
    this.resumeBtn = $("#resume-btn");
    this.quitBtn = $("#quit-btn");
    this.newBest = $("#new-best");
    this.toastTimer = null;
    this.lastHud = 0;
    this.isTouch = matchMedia("(pointer: coarse)").matches || navigator.maxTouchPoints > 0;

    this.scoreEl = $("#score-value");
    this.distanceEl = $("#distance-value");
    this.shardEl = $("#shard-value");
    this.speedEl = $("#speed-value");
    this.speedBar = $("#speed-bar");
    this.comboEl = $("#combo");
    this.comboValue = $("#combo-value");
    this.comboBar = $("#combo-bar");
    this.shieldPower = $("#power-shield");
    this.boostPower = $("#power-boost");
    this.shieldTime = $("#shield-time");
    this.boostTime = $("#boost-time");
    this.menuBest = $("#menu-best");
    this.finalScore = $("#final-score");
    this.finalDistance = $("#final-distance");
    this.finalShards = $("#final-shards");
    this.finalCombo = $("#final-combo");
    this.overTitle = $("#over-title");
    this.overCopy = $("#over-copy");
    this.pauseCopy = $("#pause-screen .modal-card__copy");

    this.bind();
  }

  bind() {
    this.startBtn?.addEventListener("click", () => this.game.startRun());
    this.againBtn?.addEventListener("click", () => this.game.startRun());
    this.homeBtn?.addEventListener("click", () => this.game.returnToMenu());
    this.resumeBtn?.addEventListener("click", () => this.game.resume());
    this.quitBtn?.addEventListener("click", () => this.game.returnToMenu());
    this.pauseBtn?.addEventListener("click", () => this.game.togglePause());
    this.soundBtn?.addEventListener("click", () => this.game.toggleSound());

    $$("#mobile-controls button").forEach((button) => {
      button.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        this.game.action(button.dataset.act);
      });
    });
  }

  setLoading(progress, status) {
    const pct = Math.max(0, Math.min(1, progress));
    this.loadingBar.style.width = `${Math.round(pct * 100)}%`;
    if (status) this.loadingStatus.textContent = status;
  }

  hideLoading() {
    this.loading.classList.add("is-hidden");
    window.setTimeout(() => {
      this.loading.style.display = "none";
    }, 900);
  }

  showStart(bestScore = 0) {
    this.startScreen.classList.remove("is-hidden");
    this.hud.classList.add("is-hidden");
    this.pauseScreen.classList.add("is-hidden");
    this.gameoverScreen.classList.add("is-hidden");
    this.mobileControls.classList.add("is-hidden");
    this.mobileControls.setAttribute("aria-hidden", "true");
    this.countdownEl.textContent = "";
    this.menuBest.textContent = formatNumber(bestScore);
    this.speedFx.classList.remove("is-on");
    this.setCombo(1, true);
  }

  enterRun() {
    this.startScreen.classList.add("is-hidden");
    this.hud.classList.remove("is-hidden");
    this.pauseScreen.classList.add("is-hidden");
    this.gameoverScreen.classList.add("is-hidden");
    this.mobileControls.classList.toggle("is-hidden", !this.isTouch);
    this.mobileControls.setAttribute("aria-hidden", String(!this.isTouch));
    this.menuBest.textContent = formatNumber(this.game.bestScore);
  }

  showPause() {
    this.pauseScreen.classList.remove("is-hidden");
    this.hud.classList.add("is-hidden");
    this.mobileControls.classList.add("is-hidden");
    this.mobileControls.setAttribute("aria-hidden", "true");
  }

  hidePause() {
    this.pauseScreen.classList.add("is-hidden");
    this.hud.classList.remove("is-hidden");
    this.mobileControls.classList.toggle("is-hidden", !this.isTouch);
    this.mobileControls.setAttribute("aria-hidden", String(!this.isTouch));
  }

  showGameOver(stats) {
    this.gameoverScreen.classList.remove("is-hidden");
    this.hud.classList.add("is-hidden");
    this.mobileControls.classList.add("is-hidden");
    this.mobileControls.setAttribute("aria-hidden", "true");
    this.speedFx.classList.remove("is-on");
    this.finalScore.textContent = formatNumber(stats.score);
    this.finalDistance.textContent = formatNumber(stats.distance);
    this.finalShards.textContent = formatNumber(stats.shards);
    this.finalCombo.textContent = `x${stats.bestCombo}`;
    this.newBest.classList.toggle("is-hidden", !stats.newBest);

    if (stats.cause === "fall") {
      this.overTitle.textContent = "GAP GOT YOU";
      this.overCopy.textContent = "The city opened up beneath your feet. Jump earlier next time.";
    } else if (stats.cause === "hit") {
      this.overTitle.textContent = "RUN OVER";
      this.overCopy.textContent = "A clean line is everything. Read the neon, then commit.";
    } else {
      this.overTitle.textContent = "SIGNAL LOST";
      this.overCopy.textContent = "The skyline always wins the first round.";
    }
  }

  hideGameOver() {
    this.gameoverScreen.classList.add("is-hidden");
  }

  countdown(text) {
    this.countdownEl.textContent = text;
    this.countdownEl.classList.remove("pop");
    void this.countdownEl.offsetWidth;
    this.countdownEl.classList.add("pop");
  }

  hideCountdown() {
    this.countdownEl.textContent = "";
    this.countdownEl.classList.remove("pop");
  }

  toast(text, kind = "", duration = 1500) {
    window.clearTimeout(this.toastTimer);
    this.toastEl.textContent = text;
    this.toastEl.className = `toast is-on ${kind ? `is-${kind}` : ""}`;
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove("is-on");
    }, duration);
  }

  flash() {
    this.flashEl.classList.remove("hit");
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add("hit");
  }

  setCombo(combo, hide = false) {
    this.comboValue.textContent = `x${combo}`;
    this.comboEl.classList.toggle("is-hidden", hide || combo <= 1);
    this.comboBar.style.transform = `scaleX(${Math.max(0, Math.min(1, this.game.comboTimer / 2.7))})`;
  }

  setSound(muted) {
    this.soundBtn.classList.toggle("is-muted", muted);
  }

  updateHUD(game) {
    const now = performance.now();
    if (now - this.lastHud < 55) return;
    this.lastHud = now;

    this.scoreEl.textContent = formatNumber(game.score);
    this.distanceEl.textContent = formatNumber(game.distance);
    this.shardEl.textContent = formatNumber(game.shards);
    const kmh = Math.round(game.speed * 3.6);
    this.speedEl.textContent = String(kmh).padStart(2, "0");
    this.speedBar.style.width = `${Math.min(100, 36 + (kmh / 120) * 64)}%`;

    this.comboValue.textContent = `x${game.combo}`;
    this.comboEl.classList.toggle("is-hidden", game.combo <= 1);
    this.comboBar.style.transform = `scaleX(${Math.max(0, Math.min(1, game.comboTimer / 2.7))})`;

    const shieldActive = game.player.shieldTimer > 0;
    this.shieldPower.classList.toggle("is-active", shieldActive);
    this.shieldTime.textContent = shieldActive ? `${game.player.shieldTimer.toFixed(1)}S` : "READY";

    const boostActive = game.player.boostTimer > 0;
    this.boostPower.classList.toggle("is-active", boostActive);
    this.boostTime.textContent = boostActive ? `${game.player.boostTimer.toFixed(1)}S` : "READY";

    const boostFx = boostActive || game.player.shieldTimer > 0;
    this.speedFx.classList.toggle("is-on", boostActive || game.speed > 26.5);
  }
}
