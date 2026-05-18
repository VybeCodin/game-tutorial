"use client";

import { useEffect, useRef, useState } from "react";

const VIEW_W = 960;
const VIEW_H = 540;
const TILE = 32;
const GRAVITY = 0.7;
const MOVE_ACCEL = 0.9;
const MAX_RUN = 5.2;
const FRICTION = 0.82;
const JUMP_VEL = -13;
const JUMP_HOLD_BOOST = -0.55;
const MAX_JUMP_HOLD_FRAMES = 14;

// Level map. Wider than the viewport for side-scrolling.
// G = ground, B = brick, ? = question block, C = coin, E = enemy, F = flag, P = player start, . = empty
const LEVEL = [
  "................................................................................................",
  "................................................................................................",
  "................................................................................................",
  "................................................................................................",
  "................................................................................................",
  "................................................................................................",
  "..........CCC...................................................................................",
  "................................................................................................",
  "...........BBB?BB....................CCCC......................................................",
  "................................................................................................",
  "............................CCC................BBBB?BBB........................................",
  "................................................................................................",
  "...P............................BB..........................................................F..",
  "................................................................................................",
  "................BB?B..............................CCCC.........BBBB............................",
  "................................................................................................",
  ".........................E.........E................E............E................E........E...",
  "GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG",
  "GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG",
];

type Solid = { x: number; y: number; w: number; h: number; kind: "ground" | "brick" | "qblock"; bumped?: boolean; spentCoin?: boolean };
type Coin = { x: number; y: number; r: number; taken: boolean; bobT: number };
type Enemy = { x: number; y: number; w: number; h: number; vx: number; vy: number; alive: boolean; squashT: number };
type Flag = { x: number; y: number };

function buildLevel() {
  const solids: Solid[] = [];
  const coins: Coin[] = [];
  const enemies: Enemy[] = [];
  let player = { x: 64, y: 64 };
  let flag: Flag = { x: 0, y: 0 };

  for (let row = 0; row < LEVEL.length; row++) {
    for (let col = 0; col < LEVEL[row].length; col++) {
      const ch = LEVEL[row][col];
      const x = col * TILE;
      const y = row * TILE;
      if (ch === "G") solids.push({ x, y, w: TILE, h: TILE, kind: "ground" });
      else if (ch === "B") solids.push({ x, y, w: TILE, h: TILE, kind: "brick" });
      else if (ch === "?") solids.push({ x, y, w: TILE, h: TILE, kind: "qblock" });
      else if (ch === "C") coins.push({ x: x + TILE / 2, y: y + TILE / 2, r: 8, taken: false, bobT: Math.random() * Math.PI * 2 });
      else if (ch === "E") enemies.push({ x, y: y + 4, w: TILE - 4, h: TILE - 4, vx: -1.2, vy: 0, alive: true, squashT: 0 });
      else if (ch === "P") player = { x, y };
      else if (ch === "F") flag = { x: x + TILE / 2, y };
    }
  }
  const worldW = LEVEL[0].length * TILE;
  const worldH = LEVEL.length * TILE;
  return { solids, coins, enemies, player, flag, worldW, worldH };
}

function rectsOverlap(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export default function Game() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hud, setHud] = useState({ coins: 0, lives: 3, status: "playing" as "playing" | "win" | "dead" });

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    canvas.width = VIEW_W;
    canvas.height = VIEW_H;

    let level = buildLevel();
    const player = {
      x: level.player.x,
      y: level.player.y,
      w: 26,
      h: 30,
      vx: 0,
      vy: 0,
      onGround: false,
      facing: 1 as 1 | -1,
      jumpHeld: false,
      jumpFrames: 0,
      coyote: 0,
      runT: 0,
      invuln: 0,
    };
    let coinsCollected = 0;
    let lives = 3;
    let status: "playing" | "win" | "dead" = "playing";
    let cameraX = 0;
    let deathTimer = 0;

    const keys: Record<string, boolean> = {};
    const onKeyDown = (e: KeyboardEvent) => {
      if ([" ", "ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown"].includes(e.key)) e.preventDefault();
      keys[e.key.toLowerCase()] = true;
      if (status !== "playing" && (e.key === "Enter" || e.key === " " || e.key.toLowerCase() === "r")) {
        resetGame();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => { keys[e.key.toLowerCase()] = false; };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    function resetPlayer() {
      player.x = level.player.x;
      player.y = level.player.y;
      player.vx = 0;
      player.vy = 0;
      player.invuln = 90;
    }
    function resetGame() {
      level = buildLevel();
      coinsCollected = 0;
      lives = 3;
      status = "playing";
      cameraX = 0;
      deathTimer = 0;
      resetPlayer();
      setHud({ coins: 0, lives: 3, status: "playing" });
    }

    function damagePlayer() {
      if (player.invuln > 0) return;
      lives -= 1;
      if (lives <= 0) {
        status = "dead";
        deathTimer = 0;
        setHud({ coins: coinsCollected, lives: 0, status: "dead" });
      } else {
        resetPlayer();
        setHud({ coins: coinsCollected, lives, status: "playing" });
      }
    }

    function moveAndCollide(entity: { x: number; y: number; w: number; h: number; vx: number; vy: number; onGround?: boolean }, isPlayer = false) {
      // Horizontal
      entity.x += entity.vx;
      for (const s of level.solids) {
        if (rectsOverlap(entity, s)) {
          if (entity.vx > 0) entity.x = s.x - entity.w;
          else if (entity.vx < 0) entity.x = s.x + s.w;
          entity.vx = 0;
        }
      }
      // Vertical
      entity.y += entity.vy;
      let landed = false;
      for (const s of level.solids) {
        if (rectsOverlap(entity, s)) {
          if (entity.vy > 0) {
            entity.y = s.y - entity.h;
            entity.vy = 0;
            landed = true;
          } else if (entity.vy < 0) {
            entity.y = s.y + s.h;
            entity.vy = 0;
            if (isPlayer) {
              if (s.kind === "qblock" && !s.spentCoin) {
                s.spentCoin = true;
                s.bumped = true;
                coinsCollected += 1;
                setHud((h) => ({ ...h, coins: coinsCollected }));
              } else if (s.kind === "brick") {
                s.bumped = true;
              }
            }
          }
        }
      }
      if (isPlayer) (entity as any).onGround = landed;
    }

    function update() {
      if (status !== "playing") {
        deathTimer += 1;
        return;
      }

      // Input
      const left = keys["arrowleft"] || keys["a"];
      const right = keys["arrowright"] || keys["d"];
      const jumpKey = keys[" "] || keys["arrowup"] || keys["w"];

      if (left && !right) {
        player.vx -= MOVE_ACCEL;
        player.facing = -1;
      } else if (right && !left) {
        player.vx += MOVE_ACCEL;
        player.facing = 1;
      } else {
        player.vx *= FRICTION;
        if (Math.abs(player.vx) < 0.1) player.vx = 0;
      }
      player.vx = Math.max(-MAX_RUN, Math.min(MAX_RUN, player.vx));

      // Jump
      if (jumpKey) {
        if (!player.jumpHeld && (player.onGround || player.coyote > 0)) {
          player.vy = JUMP_VEL;
          player.jumpFrames = 0;
          player.coyote = 0;
        } else if (player.jumpFrames < MAX_JUMP_HOLD_FRAMES && player.vy < 0) {
          player.vy += JUMP_HOLD_BOOST;
          player.jumpFrames += 1;
        }
        player.jumpHeld = true;
      } else {
        player.jumpHeld = false;
        player.jumpFrames = MAX_JUMP_HOLD_FRAMES;
      }

      // Gravity
      player.vy += GRAVITY;
      if (player.vy > 16) player.vy = 16;

      // Track previous onGround for coyote
      const wasOnGround = player.onGround;
      moveAndCollide(player, true);
      if (wasOnGround && !player.onGround) player.coyote = 6;
      else if (player.coyote > 0) player.coyote -= 1;

      if (Math.abs(player.vx) > 0.2 && player.onGround) player.runT += Math.abs(player.vx) * 0.05;

      // Fell off the world
      if (player.y > level.worldH + 100) damagePlayer();

      if (player.invuln > 0) player.invuln -= 1;

      // Enemies
      for (const e of level.enemies) {
        if (!e.alive) {
          if (e.squashT > 0) e.squashT -= 1;
          continue;
        }
        e.vy += GRAVITY;
        if (e.vy > 14) e.vy = 14;
        const prevX = e.x;
        moveAndCollide(e as any, false);
        // Edge / wall turn: if didn't move horizontally, flip
        if (e.x === prevX) e.vx *= -1;

        if (rectsOverlap(player, e)) {
          const playerBottom = player.y + player.h;
          if (player.vy > 0 && playerBottom - e.y < 18) {
            e.alive = false;
            e.squashT = 20;
            player.vy = -9; // bounce
          } else {
            damagePlayer();
          }
        }
      }

      // Coins
      for (const c of level.coins) {
        if (c.taken) continue;
        c.bobT += 0.18;
        const cb = { x: c.x - c.r, y: c.y - c.r, w: c.r * 2, h: c.r * 2 };
        if (rectsOverlap(player, cb)) {
          c.taken = true;
          coinsCollected += 1;
          setHud((h) => ({ ...h, coins: coinsCollected }));
        }
      }

      // Flag
      const flagRect = { x: level.flag.x - 4, y: level.flag.y, w: 8, h: 5 * TILE };
      if (rectsOverlap(player, flagRect)) {
        status = "win";
        setHud((h) => ({ ...h, status: "win" }));
      }

      // Block bump easing
      for (const s of level.solids) if (s.bumped) s.bumped = false;

      // Camera follow
      const targetCam = Math.max(0, Math.min(level.worldW - VIEW_W, player.x + player.w / 2 - VIEW_W / 2));
      cameraX += (targetCam - cameraX) * 0.15;
    }

    function drawSky() {
      const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
      g.addColorStop(0, "#6cc1ff");
      g.addColorStop(1, "#bfe5ff");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      // Parallax clouds
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      const cloudOffset = -cameraX * 0.25;
      for (let i = 0; i < 8; i++) {
        const cx = ((i * 220 + cloudOffset) % (level.worldW + 400) + level.worldW + 400) % (level.worldW + 400) - 200;
        const cy = 60 + (i % 3) * 30;
        cloud(cx, cy);
      }
      // Parallax hills
      ctx.fillStyle = "#3aa063";
      const hillOffset = -cameraX * 0.5;
      for (let i = 0; i < 12; i++) {
        const hx = ((i * 200 + hillOffset) % (level.worldW + 400) + level.worldW + 400) % (level.worldW + 400) - 200;
        ctx.beginPath();
        ctx.arc(hx, VIEW_H - 80, 110, Math.PI, 0);
        ctx.fill();
      }
    }
    function cloud(x: number, y: number) {
      ctx.beginPath();
      ctx.arc(x, y, 18, 0, Math.PI * 2);
      ctx.arc(x + 22, y - 6, 22, 0, Math.PI * 2);
      ctx.arc(x + 48, y, 18, 0, Math.PI * 2);
      ctx.arc(x + 24, y + 8, 20, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawSolid(s: Solid) {
      const x = s.x - cameraX;
      const y = s.y;
      if (s.kind === "ground") {
        ctx.fillStyle = "#7a3f1d";
        ctx.fillRect(x, y, s.w, s.h);
        ctx.fillStyle = "#3aa063";
        ctx.fillRect(x, y, s.w, 6);
        ctx.fillStyle = "rgba(0,0,0,0.15)";
        ctx.fillRect(x, y + s.h - 4, s.w, 4);
      } else if (s.kind === "brick") {
        ctx.fillStyle = "#b5471c";
        ctx.fillRect(x, y, s.w, s.h);
        ctx.strokeStyle = "rgba(0,0,0,0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y + s.h / 2);
        ctx.lineTo(x + s.w, y + s.h / 2);
        ctx.moveTo(x + s.w / 2, y);
        ctx.lineTo(x + s.w / 2, y + s.h / 2);
        ctx.moveTo(x + s.w / 4, y + s.h / 2);
        ctx.lineTo(x + s.w / 4, y + s.h);
        ctx.moveTo(x + (3 * s.w) / 4, y + s.h / 2);
        ctx.lineTo(x + (3 * s.w) / 4, y + s.h);
        ctx.stroke();
      } else if (s.kind === "qblock") {
        ctx.fillStyle = s.spentCoin ? "#6b5a2a" : "#e6a82a";
        ctx.fillRect(x, y, s.w, s.h);
        ctx.strokeStyle = "rgba(0,0,0,0.5)";
        ctx.strokeRect(x + 0.5, y + 0.5, s.w - 1, s.h - 1);
        ctx.fillStyle = "rgba(255,255,255,0.95)";
        ctx.font = "bold 22px ui-sans-serif, system-ui";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(s.spentCoin ? "·" : "?", x + s.w / 2, y + s.h / 2 + 1);
      }
    }

    function drawCoin(c: Coin) {
      if (c.taken) return;
      const x = c.x - cameraX;
      const y = c.y + Math.sin(c.bobT) * 2;
      const r = c.r;
      ctx.fillStyle = "#ffd84a";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#b88a1a";
      ctx.fillRect(x - 2, y - 4, 4, 8);
    }

    function drawEnemy(e: Enemy) {
      const x = e.x - cameraX;
      const y = e.y;
      if (!e.alive) {
        if (e.squashT > 0) {
          ctx.fillStyle = "#7b4a23";
          ctx.fillRect(x, y + e.h - 8, e.w, 8);
        }
        return;
      }
      // Body
      ctx.fillStyle = "#7b4a23";
      ctx.fillRect(x, y + 6, e.w, e.h - 6);
      // Head
      ctx.beginPath();
      ctx.arc(x + e.w / 2, y + 10, e.w / 2, Math.PI, 0);
      ctx.fill();
      // Feet
      ctx.fillStyle = "#3a1f10";
      ctx.fillRect(x - 2, y + e.h - 5, 8, 5);
      ctx.fillRect(x + e.w - 6, y + e.h - 5, 8, 5);
      // Eyes
      ctx.fillStyle = "#fff";
      ctx.fillRect(x + 6, y + 8, 5, 6);
      ctx.fillRect(x + e.w - 11, y + 8, 5, 6);
      ctx.fillStyle = "#000";
      ctx.fillRect(x + 8, y + 10, 2, 4);
      ctx.fillRect(x + e.w - 9, y + 10, 2, 4);
    }

    function drawFlag() {
      const x = level.flag.x - cameraX;
      const baseY = level.flag.y;
      const poleH = 5 * TILE;
      ctx.fillStyle = "#c0c8d0";
      ctx.fillRect(x - 2, baseY, 4, poleH);
      ctx.fillStyle = "#e23a3a";
      ctx.beginPath();
      ctx.moveTo(x + 2, baseY + 6);
      ctx.lineTo(x + 40, baseY + 18);
      ctx.lineTo(x + 2, baseY + 30);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#222";
      ctx.beginPath();
      ctx.arc(x, baseY, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawPlayer() {
      const x = player.x - cameraX;
      const y = player.y;
      const flicker = player.invuln > 0 && Math.floor(player.invuln / 4) % 2 === 0;
      if (flicker) return;
      // Body / overalls
      ctx.fillStyle = "#2b6cb0";
      ctx.fillRect(x + 2, y + 14, player.w - 4, player.h - 16);
      // Shirt
      ctx.fillStyle = "#e23a3a";
      ctx.fillRect(x + 2, y + 8, player.w - 4, 8);
      // BIG HEAD — comically oversized, extending well above the hitbox
      const headW = 78;
      const headH = 66;
      const headX = x + player.w / 2 - headW / 2;
      const headY = y - headH + 12;
      // Neck shadow tuck
      ctx.fillStyle = "rgba(0,0,0,0.15)";
      ctx.fillRect(x + 4, y + 6, player.w - 8, 4);
      // Head (skin)
      ctx.fillStyle = "#f4c89a";
      ctx.fillRect(headX, headY + 8, headW, headH - 8);
      // Ears
      ctx.fillRect(headX - 5, headY + 34, 5, 14);
      ctx.fillRect(headX + headW, headY + 34, 5, 14);
      // Hat band (red dome on top)
      ctx.fillStyle = "#e23a3a";
      ctx.fillRect(headX, headY, headW, 22);
      // Hat brim
      ctx.fillRect(player.facing === 1 ? headX + headW - 6 : headX - 14, headY + 16, 20, 10);
      // Hat logo "M" circle
      const logoX = headX + headW / 2 + (player.facing === 1 ? 10 : -10);
      const logoY = headY + 10;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(logoX, logoY, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e23a3a";
      ctx.font = "bold 14px ui-sans-serif, system-ui";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("M", logoX, logoY + 1);
      // Mustache
      ctx.fillStyle = "#2a1410";
      ctx.fillRect(headX + 12, headY + 46, headW - 24, 8);
      // Nose
      ctx.fillStyle = "#e8a87a";
      const noseX = headX + headW / 2 - 7 + (player.facing === 1 ? 6 : -6);
      ctx.fillRect(noseX, headY + 34, 14, 14);
      // Eyes (whites + pupils)
      ctx.fillStyle = "#fff";
      const eyeY = headY + 24;
      const eye1X = headX + (player.facing === 1 ? 22 : 10);
      const eye2X = headX + (player.facing === 1 ? 46 : 34);
      ctx.fillRect(eye1X, eyeY, 10, 14);
      ctx.fillRect(eye2X, eyeY, 10, 14);
      ctx.fillStyle = "#000";
      ctx.fillRect(eye1X + (player.facing === 1 ? 5 : 2), eyeY + 4, 3, 6);
      ctx.fillRect(eye2X + (player.facing === 1 ? 5 : 2), eyeY + 4, 3, 6);
      // Shoes
      ctx.fillStyle = "#3a1f10";
      ctx.fillRect(x, y + player.h - 4, 10, 4);
      ctx.fillRect(x + player.w - 10, y + player.h - 4, 10, 4);
      // Buttons
      ctx.fillStyle = "#ffd84a";
      ctx.fillRect(x + 6, y + 18, 3, 3);
      ctx.fillRect(x + player.w - 9, y + 18, 3, 3);
    }

    function drawHUD() {
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(8, 8, 240, 34);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 16px ui-monospace, monospace";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(`🪙 ${coinsCollected}   ❤ ${lives}`, 20, 25);

      if (status === "win") {
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        ctx.fillStyle = "#ffd84a";
        ctx.font = "bold 48px ui-sans-serif, system-ui";
        ctx.textAlign = "center";
        ctx.fillText("🏆 You reached the flag!", VIEW_W / 2, VIEW_H / 2 - 10);
        ctx.fillStyle = "#fff";
        ctx.font = "18px ui-sans-serif, system-ui";
        ctx.fillText(`Coins: ${coinsCollected}  ·  Press Enter to play again`, VIEW_W / 2, VIEW_H / 2 + 30);
      } else if (status === "dead") {
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        ctx.fillStyle = "#e23a3a";
        ctx.font = "bold 48px ui-sans-serif, system-ui";
        ctx.textAlign = "center";
        ctx.fillText("Game Over", VIEW_W / 2, VIEW_H / 2 - 10);
        ctx.fillStyle = "#fff";
        ctx.font = "18px ui-sans-serif, system-ui";
        ctx.fillText(`Coins: ${coinsCollected}  ·  Press Enter to try again`, VIEW_W / 2, VIEW_H / 2 + 30);
      }
    }

    function render() {
      drawSky();
      for (const s of level.solids) drawSolid(s);
      drawFlag();
      for (const c of level.coins) drawCoin(c);
      for (const e of level.enemies) drawEnemy(e);
      drawPlayer();
      drawHUD();
    }

    let raf = 0;
    let acc = 0;
    let last = performance.now();
    const STEP = 1000 / 60;
    function loop(now: number) {
      acc += now - last;
      last = now;
      if (acc > 250) acc = 250;
      while (acc >= STEP) {
        update();
        acc -= STEP;
      }
      render();
      raf = requestAnimationFrame(loop);
    }
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  return (
    <div className="rounded-xl overflow-hidden shadow-2xl ring-1 ring-white/10 bg-black/40">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        className="block w-full h-auto"
        style={{ imageRendering: "pixelated", maxWidth: VIEW_W }}
      />
      <div className="flex justify-between items-center px-3 py-2 text-xs text-slate-300 bg-black/40">
        <span>Coins: {hud.coins}</span>
        <span>Lives: {hud.lives}</span>
        <span>
          {hud.status === "win" ? "You win! Press Enter" : hud.status === "dead" ? "Game over — Press Enter" : "Playing"}
        </span>
      </div>
    </div>
  );
}
