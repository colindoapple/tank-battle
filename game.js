const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");
const scoreEl = document.querySelector("#score");
const livesEl = document.querySelector("#lives");
const enemiesEl = document.querySelector("#enemies");
const messageEl = document.querySelector("#message");
const restartBtn = document.querySelector("#restart");

const TILE = 30;
const COLS = canvas.width / TILE;
const ROWS = canvas.height / TILE;
const PLAYER_SPEED = 2.3;
const ENEMY_SPEED = 1.35;
const BULLET_SPEED = 5.4;
const PLAYER_SPAWN = { x: 10 * TILE + 3, y: 17 * TILE + 3 };
const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const level = [
  "S....................S",
  "...BBBB....SS....BBBB.",
  ".B....B..........B....",
  ".B.S..B..BBBB..B..S.B.",
  ".B....B........B....B.",
  "....SS....BB....SS....",
  "BBBB....B....B....BBBB",
  "........B....B........",
  "..SS..BBB....BBB..SS..",
  "......................",
  ".BBBB....SSSS....BBBB.",
  "......B........B......",
  "..SS..B...BB...B..SS..",
  "......B........B......",
  ".BBBB....B..B....BBBB.",
  ".........BEEB.........",
  "........BBBBBB........",
  "......................",
];

let map;
let player;
let enemies;
let bullets;
let score;
let lives;
let remainingToSpawn;
let spawnTimer;
let paused;
let gameOver;
let lastTime;
const keys = new Set();

function resetGame() {
  map = level.map((row) => row.padEnd(COLS, ".").split(""));
  player = makeTank(PLAYER_SPAWN.x, PLAYER_SPAWN.y, "up", "player");
  enemies = [];
  bullets = [];
  score = 0;
  lives = 3;
  remainingToSpawn = 12;
  spawnTimer = 0;
  paused = false;
  gameOver = false;
  lastTime = performance.now();
  messageEl.hidden = true;
  updateHud();
}

function makeTank(x, y, dir, team) {
  return {
    x,
    y,
    dir,
    team,
    size: 24,
    cooldown: 0,
    aiTimer: 0,
    shootTimer: 0,
    alive: true,
  };
}

function updateHud() {
  scoreEl.textContent = score;
  livesEl.textContent = lives;
  enemiesEl.textContent = remainingToSpawn + enemies.length;
}

function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function tankRect(tank, x = tank.x, y = tank.y) {
  return { x, y, w: tank.size, h: tank.size };
}

function solidTilesFor(rect) {
  const tiles = [];
  const left = Math.max(0, Math.floor(rect.x / TILE));
  const right = Math.min(COLS - 1, Math.floor((rect.x + rect.w - 1) / TILE));
  const top = Math.max(0, Math.floor(rect.y / TILE));
  const bottom = Math.min(ROWS - 1, Math.floor((rect.y + rect.h - 1) / TILE));

  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      if (map[y]?.[x] && map[y][x] !== ".") {
        tiles.push({ x, y, type: map[y][x] });
      }
    }
  }
  return tiles;
}

function canMove(tank, nx, ny) {
  const rect = tankRect(tank, nx, ny);
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > canvas.width || rect.y + rect.h > canvas.height) {
    return false;
  }
  if (solidTilesFor(rect).length > 0) {
    return false;
  }

  const blockers = tank.team === "player" ? enemies : [player, ...enemies.filter((enemy) => enemy !== tank)];
  return !blockers.some((other) => other.alive && rectsOverlap(rect, tankRect(other)));
}

function moveTank(tank, dir, speed) {
  tank.dir = dir;
  const delta = DIRS[dir];
  const nx = tank.x + delta.x * speed;
  const ny = tank.y + delta.y * speed;
  if (canMove(tank, nx, ny)) {
    tank.x = nx;
    tank.y = ny;
    return true;
  }
  return false;
}

function shoot(tank) {
  if (tank.cooldown > 0 || !tank.alive) return;
  const delta = DIRS[tank.dir];
  bullets.push({
    x: tank.x + tank.size / 2 - 3 + delta.x * 14,
    y: tank.y + tank.size / 2 - 3 + delta.y * 14,
    w: 6,
    h: 6,
    dir: tank.dir,
    team: tank.team,
    alive: true,
  });
  tank.cooldown = tank.team === "player" ? 330 : 760;
}

function handleInput() {
  if (keys.has("KeyW") || keys.has("ArrowUp")) moveTank(player, "up", PLAYER_SPEED);
  else if (keys.has("KeyS") || keys.has("ArrowDown")) moveTank(player, "down", PLAYER_SPEED);
  else if (keys.has("KeyA") || keys.has("ArrowLeft")) moveTank(player, "left", PLAYER_SPEED);
  else if (keys.has("KeyD") || keys.has("ArrowRight")) moveTank(player, "right", PLAYER_SPEED);

  if (keys.has("Space")) shoot(player);
}

function spawnEnemy() {
  if (remainingToSpawn <= 0 || enemies.length >= 4) return;
  const spots = [
    { x: 0 * TILE + 3, y: 0 * TILE + 3 },
    { x: 10 * TILE + 3, y: 0 * TILE + 3 },
    { x: 20 * TILE + 3, y: 0 * TILE + 3 },
  ];
  const spot = spots[Math.floor(Math.random() * spots.length)];
  const candidate = makeTank(spot.x, spot.y, "down", "enemy");
  if (canMove(candidate, candidate.x, candidate.y)) {
    enemies.push(candidate);
    remainingToSpawn -= 1;
  }
}

function updateEnemies(dt) {
  for (const enemy of enemies) {
    enemy.aiTimer -= dt;
    enemy.shootTimer -= dt;
    if (enemy.aiTimer <= 0) {
      enemy.dir = chooseEnemyDirection(enemy);
      enemy.aiTimer = 450 + Math.random() * 900;
    }
    if (!moveTank(enemy, enemy.dir, ENEMY_SPEED)) {
      enemy.dir = chooseEnemyDirection(enemy);
    }
    if (enemy.shootTimer <= 0) {
      shoot(enemy);
      enemy.shootTimer = 700 + Math.random() * 900;
    }
  }
}

function chooseEnemyDirection(enemy) {
  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  const preferred = Math.abs(dx) > Math.abs(dy)
    ? (dx > 0 ? "right" : "left")
    : (dy > 0 ? "down" : "up");
  const options = [preferred, "down", "left", "right", "up"].sort(() => Math.random() - 0.5);
  return options.find((dir) => {
    const delta = DIRS[dir];
    return canMove(enemy, enemy.x + delta.x * ENEMY_SPEED, enemy.y + delta.y * ENEMY_SPEED);
  }) || preferred;
}

function updateBullets() {
  for (const bullet of bullets) {
    const delta = DIRS[bullet.dir];
    bullet.x += delta.x * BULLET_SPEED;
    bullet.y += delta.y * BULLET_SPEED;

    if (bullet.x < -8 || bullet.y < -8 || bullet.x > canvas.width + 8 || bullet.y > canvas.height + 8) {
      bullet.alive = false;
      continue;
    }

    const tileHits = solidTilesFor(bullet);
    if (tileHits.length > 0) {
      const hit = tileHits[0];
      if (hit.type === "B") map[hit.y][hit.x] = ".";
      if (hit.type === "E") endGame(false);
      bullet.alive = false;
      continue;
    }

    if (bullet.team === "player") {
      for (const enemy of enemies) {
        if (enemy.alive && rectsOverlap(bullet, tankRect(enemy))) {
          enemy.alive = false;
          bullet.alive = false;
          score += 100;
          break;
        }
      }
    } else if (player.alive && rectsOverlap(bullet, tankRect(player))) {
      bullet.alive = false;
      lives -= 1;
      if (lives <= 0) {
        endGame(false);
      } else {
        player.x = PLAYER_SPAWN.x;
        player.y = PLAYER_SPAWN.y;
        player.dir = "up";
      }
    }
  }

  bullets = bullets.filter((bullet) => bullet.alive);
  enemies = enemies.filter((enemy) => enemy.alive);
}

function update(dt) {
  if (paused || gameOver) return;
  player.cooldown = Math.max(0, player.cooldown - dt);
  for (const enemy of enemies) enemy.cooldown = Math.max(0, enemy.cooldown - dt);

  spawnTimer -= dt;
  if (spawnTimer <= 0) {
    spawnEnemy();
    spawnTimer = 1300;
  }

  handleInput();
  updateEnemies(dt);
  updateBullets();
  updateHud();

  if (remainingToSpawn === 0 && enemies.length === 0) {
    endGame(true);
  }
}

function endGame(won) {
  gameOver = true;
  messageEl.hidden = false;
  messageEl.innerHTML = won
    ? "胜利！<br>所有敌军已被击毁"
    : "失败！<br>基地或坦克被摧毁";
}

function drawTile(x, y, type) {
  const px = x * TILE;
  const py = y * TILE;
  if (type === "B") {
    ctx.fillStyle = "#9f5d35";
    ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = "#7b4226";
    ctx.fillRect(px + 1, py + 14, TILE - 2, 3);
    ctx.fillRect(px + 14, py + 1, 3, 13);
    ctx.fillRect(px + 7, py + 17, 3, 12);
  } else if (type === "S") {
    ctx.fillStyle = "#8a9494";
    ctx.fillRect(px + 1, py + 1, TILE - 2, TILE - 2);
    ctx.fillStyle = "#c3cccc";
    ctx.fillRect(px + 5, py + 5, TILE - 10, 4);
  } else if (type === "E") {
    ctx.fillStyle = "#f5bd42";
    ctx.fillRect(px + 3, py + 4, TILE - 6, TILE - 8);
    ctx.fillStyle = "#101417";
    ctx.fillRect(px + 9, py + 10, 5, 5);
    ctx.fillRect(px + 16, py + 10, 5, 5);
    ctx.fillRect(px + 10, py + 19, 10, 3);
  }
}

function drawTank(tank) {
  const color = tank.team === "player" ? "#59c982" : "#ef5b4f";
  const dark = tank.team === "player" ? "#276c45" : "#7b2f2a";
  ctx.save();
  ctx.translate(tank.x + tank.size / 2, tank.y + tank.size / 2);
  const angle = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[tank.dir];
  ctx.rotate(angle);
  ctx.fillStyle = dark;
  ctx.fillRect(-12, -12, 6, 24);
  ctx.fillRect(6, -12, 6, 24);
  ctx.fillStyle = color;
  ctx.fillRect(-8, -10, 16, 20);
  ctx.fillStyle = "#11181b";
  ctx.fillRect(-3, -16, 6, 18);
  ctx.fillStyle = "#f7f2d7";
  ctx.fillRect(-5, -5, 10, 10);
  ctx.restore();
}

function draw() {
  ctx.fillStyle = "#0c1113";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = "rgba(255,255,255,0.025)";
  for (let x = 0; x <= COLS; x += 1) {
    ctx.beginPath();
    ctx.moveTo(x * TILE, 0);
    ctx.lineTo(x * TILE, canvas.height);
    ctx.stroke();
  }
  for (let y = 0; y <= ROWS; y += 1) {
    ctx.beginPath();
    ctx.moveTo(0, y * TILE);
    ctx.lineTo(canvas.width, y * TILE);
    ctx.stroke();
  }

  for (let y = 0; y < ROWS; y += 1) {
    for (let x = 0; x < COLS; x += 1) {
      drawTile(x, y, map[y][x]);
    }
  }

  for (const bullet of bullets) {
    ctx.fillStyle = bullet.team === "player" ? "#f5bd42" : "#ffefe2";
    ctx.fillRect(bullet.x, bullet.y, bullet.w, bullet.h);
  }

  drawTank(player);
  for (const enemy of enemies) drawTank(enemy);

  if (paused && !gameOver) {
    messageEl.hidden = false;
    messageEl.textContent = "暂停中";
  } else if (!gameOver) {
    messageEl.hidden = true;
  }
}

function loop(now) {
  const dt = Math.min(32, now - lastTime);
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

window.addEventListener("keydown", (event) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code)) {
    event.preventDefault();
  }
  if (event.code === "KeyP") {
    paused = !paused;
    return;
  }
  keys.add(event.code);
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

restartBtn.addEventListener("click", resetGame);

resetGame();
requestAnimationFrame(loop);
