// The page's only script: the hero demo (a message, Gus thinking, his reply and new part), a playhead that walks
// the loop at the app's tempo, a pause button, and the Wi-Fi switch in "How it works".
// With Reduce Motion on, the demo shows its final frame and nothing moves.

(() => {
  const STEP_MS = 60000 / 92 / 4; // a sixteenth note at 92 BPM
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const room = document.getElementById("demo");
  const pause = room?.querySelector(".pause");
  const hero = document.querySelector(".hero");
  const gus = hero?.querySelector(".stage .f-drums");

  // Demo script, in loop steps: idle, the message lands, Gus reads it (about 1.5 s), then the reply holds.
  const SCRIPT = [
    ["idle", 32],
    ["sent", 6],
    ["think", 9],
    ["reply", 96],
  ];
  let paused = false;
  let step = 0;
  let scene = 0;
  let left = SCRIPT[0][1];
  let timer;

  const setScene = (name) => {
    room.dataset.step = name;
    if (gus) gus.className = `fig f-drums ${name === "think" ? "st-think" : name === "reply" ? "st-happy" : "st-idle"}`;
  };

  const strips = () => [...document.querySelectorAll(".strip")].filter((s) => s.offsetParent && getComputedStyle(s).visibility !== "hidden");

  const tick = () => {
    const col = step % 32;
    for (const s of document.querySelectorAll(".strip i.now")) s.classList.remove("now");
    for (const s of strips()) s.children[col]?.classList.add("now");
    step++;
    if (--left <= 0) {
      scene = (scene + 1) % SCRIPT.length;
      left = SCRIPT[scene][1];
      setScene(SCRIPT[scene][0]);
    }
  };

  const start = () => {
    clearInterval(timer);
    hero?.classList.add("playing");
    timer = setInterval(tick, STEP_MS);
  };

  const stop = () => {
    clearInterval(timer);
    hero?.classList.remove("playing");
  };

  const still = () => {
    stop();
    for (const s of document.querySelectorAll(".strip i.now")) s.classList.remove("now");
    setScene("reply");
  };

  const apply = () => {
    if (!room) return;
    if (reduce.matches) {
      still();
      if (pause) pause.hidden = true;
      return;
    }
    if (pause) pause.hidden = false;
    if (paused) stop();
    else start();
  };

  pause?.addEventListener("click", () => {
    paused = !paused;
    pause.setAttribute("aria-pressed", String(paused));
    pause.textContent = paused ? "Play" : "Pause";
    apply();
  });

  // Stop the timer while the page is hidden.
  document.addEventListener("visibilitychange", () => (document.hidden ? stop() : apply()));
  reduce.addEventListener?.("change", apply);

  if (room) {
    setScene(SCRIPT[0][0]);
    apply();
  }

  // Wi-Fi switch: the cloud step dims, the steps on this computer keep going.
  const wifi = document.getElementById("wifi");
  const split = document.querySelector(".split");
  wifi?.addEventListener("click", () => {
    const off = wifi.getAttribute("aria-pressed") !== "true";
    wifi.setAttribute("aria-pressed", String(off));
    wifi.textContent = off ? "Turn Wi-Fi back on" : "Turn off Wi-Fi";
    if (split) split.dataset.offline = String(off);
  });
})();
