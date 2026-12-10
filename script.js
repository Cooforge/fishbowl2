(() => {
  'use strict';

  const COUNTS = [1, 5, 10, 25, 50, 100, 250, 500, 750, 1000, 1250, 1500, 1750, 2000];
  const MAX = COUNTS[COUNTS.length - 1];
  const FISH_R = '><(((°>';
  const FISH_L = '<°)))><';
  const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", "Courier New", monospace';
  const SPR_F = 24;
  const TARGET = 60; // chỉ đo/hiển thị tối đa 60 FPS

  const $ = (s) => document.querySelector(s);
  const canvas = $('#tank');
  const ctx = canvas.getContext('2d');
  const countText = $('#countText');
  const fpsText = $('#fpsText');
  const panel = $('#panel');
  const btnPanel = $('#btnPanel');
  const btnFish = $('#btnFish');
  const btnAuto = $('#btnAuto');
  const titleEl = $('.panel-title');
  const chips = Array.prototype.slice.call(document.querySelectorAll('.chip[data-n]'));

  // Dữ liệu từng con cá (đơn vị vận tốc: "base" px / giây)
  const X = new Float32Array(MAX), Y = new Float32Array(MAX);
  const VX = new Float32Array(MAX), VY = new Float32Array(MAX);
  const TVX = new Float32Array(MAX), TVY = new Float32Array(MAX);
  const SPD = new Float32Array(MAX), SZ = new Float32Array(MAX), AL = new Float32Array(MAX);
  const PH = new Float32Array(MAX), FQ = new Float32Array(MAX), TM = new Float32Array(MAX), GR = new Float32Array(MAX);

  const bubbles = [];
  let W = 0, H = 0, dpr = 1, base = 14;
  let count = 50, showFish = true;
  let auto = false, autoCount = 50, autoCeil = MAX, ft = 0, ftN = 0, active = 0, autoState = '', work = 0, autoCeilT = 0, ftF = 0, autoCut = 0, awN = 0, awT = 0, awW = 0, autoMode = 0, autoWarm = 0, badRun = 0;
  let sprR = null, sprL = null;

  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function buildSprites() {
    const px = SPR_F * dpr;
    const font = '700 ' + px + 'px ' + MONO;
    const m = document.createElement('canvas').getContext('2d');
    m.font = font;
    const w = Math.ceil(Math.max(m.measureText(FISH_R).width, m.measureText(FISH_L).width)) + 8;
    const h = Math.ceil(px * 1.4);
    const make = (text) => {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.font = font; g.fillStyle = '#fff';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, w / 2, h / 2);
      return c;
    };
    sprR = make(FISH_R);
    sprL = make(FISH_L);
  }

  // mode: 'start' hiện ngay, 'pop' mờ dần hiện ra, 'edge' bơi vào từ mép màn hình
  function initFish(i, mode) {
    const d = Math.random();
    const dir = Math.random() < 0.5 ? -1 : 1;
    SZ[i] = 0.6 + d * 0.9;
    AL[i] = 0.3 + d * 0.7;
    SPD[i] = rand(3, 7) * (0.7 + 0.6 * d);
    X[i] = mode === 'edge' ? (dir > 0 ? -base * 4 : W + base * 4) : rand(0, W);
    Y[i] = rand(H * 0.05, H * 0.95);
    GR[i] = mode === 'pop' ? 0 : 1;
    TVX[i] = VX[i] = dir * SPD[i] * rand(0.6, 1.2);
    TVY[i] = VY[i] = rand(-0.5, 0.5) * SPD[i] * 0.6;
    PH[i] = rand(0, 6.28);
    FQ[i] = rand(2, 5);
    TM[i] = rand(0.5, 6);
  }

  function initBubbles() {
    bubbles.length = 0;
    const n = clamp(Math.round(W / 40), 10, 36);
    for (let i = 0; i < n; i++) {
      bubbles.push({ x: rand(0, W), y: rand(0, H), r: rand(1.5, 5), v: rand(10, 36), ph: rand(0, 6.28) });
    }
  }

  function resize() {
    const nw = canvas.clientWidth || window.innerWidth;
    const nh = canvas.clientHeight || window.innerHeight;
    const ndpr = Math.min(window.devicePixelRatio || 1, 2);
    if (nw === W && nh === H && ndpr === dpr) return;
    const first = W === 0;
    for (let i = 0; i < MAX && !first; i++) {
      X[i] = X[i] * nw / W;
      Y[i] = Y[i] * nh / H;
    }
    W = nw; H = nh;
    canvas.width = Math.round(W * ndpr);
    canvas.height = Math.round(H * ndpr);
    base = clamp(Math.min(W, H) / 38, 11, 20);
    if (ndpr !== dpr || !sprR) { dpr = ndpr; buildSprites(); }
    if (first) for (let i = 0; i < MAX; i++) initFish(i, 'start');
    initBubbles();
  }

  function update(dt, t) {
    const m = base * 4, my = base * 2.4;
    const kx = Math.min(1, dt * 1.6), ky = Math.min(1, dt * 2.2);
    for (let i = 0; i < active; i++) {
      const g = GR[i] + (i < count ? dt * 2 : -dt * 2);
      GR[i] = g > 1 ? 1 : (g < 0 ? 0 : g);
      let tm = TM[i] - dt;
      if (tm <= 0) {
        tm = rand(1.5, 6.5);
        const s = SPD[i] * rand(0.55, 1.35);
        const cur = TVX[i] < 0 ? -1 : 1;
        const dir = Math.random() < 0.38 ? -cur : cur;
        TVX[i] = dir * s;
        TVY[i] = rand(-0.5, 0.5) * s * 0.7;
      }
      TM[i] = tm;
      let tvx = TVX[i], tvy = TVY[i];
      const xi = X[i], yi = Y[i];
      if (xi < m && tvx < 0) tvx = TVX[i] = -tvx;
      else if (xi > W - m && tvx > 0) tvx = TVX[i] = -tvx;
      if (yi < my && tvy < 0) tvy = TVY[i] = -tvy;
      else if (yi > H - my && tvy > 0) tvy = TVY[i] = -tvy;
      VX[i] += (tvx - VX[i]) * kx;
      VY[i] += (tvy - VY[i]) * ky;
      X[i] = clamp(xi + VX[i] * base * dt, -m, W + m);
      Y[i] = clamp(yi + (VY[i] + Math.sin(t * FQ[i] + PH[i]) * 0.9) * base * dt, -my, H + my);
    }
    while (active > count && active > 0 && GR[active - 1] <= 0) active--;
    for (let j = 0; j < bubbles.length; j++) {
      const b = bubbles[j];
      b.y -= b.v * dt;
      b.x += Math.sin(t + b.ph) * 8 * dt;
      if (b.y < -10) { b.y = H + 10; b.x = rand(0, W); }
    }
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let j = 0; j < bubbles.length; j++) {
      const b = bubbles[j];
      ctx.moveTo(b.x + b.r, b.y);
      ctx.arc(b.x, b.y, b.r, 0, 6.2832);
    }
    ctx.stroke();

    if (!showFish) return;
    const k0 = base / SPR_F;
    for (let i = 0; i < active; i++) {
      if (GR[i] <= 0) continue;
      const vx = VX[i];
      const right = vx >= 0;
      const spr = right ? sprR : sprL;
      const k = k0 * SZ[i];
      const dw = spr.width * k, dh = spr.height * k;
      const tilt = clamp(Math.atan2(VY[i], Math.abs(vx) + 0.5), -0.5, 0.5) * (right ? 1 : -1);
      const c = Math.cos(tilt), s = Math.sin(tilt);
      ctx.setTransform(c, s, -s, c, X[i] * dpr, Y[i] * dpr);
      ctx.globalAlpha = AL[i] * GR[i];
      ctx.drawImage(spr, -dw / 2, -dh / 2, dw, dh);
    }
  }

  function setCount(n, fromAuto) {
    n = clamp(Math.round(n), 1, MAX);
    if (n > active) {
      const mode = fromAuto && n - active <= 8 ? 'edge' : 'pop';
      for (let i = active; i < n; i++) initFish(i, mode);
      active = n;
    }
    count = n;
    countText.textContent = String(n);
    chips.forEach((c) => {
      const on = Number(c.dataset.n) === n;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (!fromAuto) setAuto(false);
  }

  function setAutoState(st) {
    if (st === autoState) return;
    autoState = st;
    titleEl.textContent = st ? 'Auto: ' + st : 'Chọn số lượng cá';
  }

  function setAuto(on) {
    auto = on;
    btnAuto.classList.toggle('is-active', on);
    btnAuto.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) { autoCount = count; autoCeil = MAX; autoCeilT = 0; autoCut = 0; awN = awT = awW = 0; autoMode = 0; badRun = 0; autoWarm = 2; setAutoState('đang đo FPS…'); } else setAutoState('');
  }

  // Auto đánh giá theo từng cửa sổ 0,5 giây (bỏ qua vài khung hình giật lẻ tẻ, không bị kẹt vì nhiễu)
  function autoSample(real, w) {
    if (!showFish || real >= 0.5) { awN = 0; awT = 0; awW = 0; return; }
    awN++; awT += real; awW += w;
    if (awT < 0.5) return;
    const fps = Math.min(TARGET, awN / awT);
    const load = (awW / awN) / (1000 / TARGET);   // phần ngân sách khung hình (16,7ms) đã dùng
    awN = 0; awT = 0; awW = 0;
    if (autoWarm > 0) { autoWarm--; return; }
    if (fps < 53 || load > 0.75) {
      badRun++;                                       // chậm 1 cửa sổ: chỉ dừng thêm cá; chậm 2 cửa sổ liền: mới bớt
      autoMode = 0;
      if (badRun >= 2 && autoCut <= 0) autoCut = Math.max(1, autoCount * 0.88);  // lùi hẳn 12% để có chỗ dự phòng
    } else {
      badRun = 0;
      autoMode = fps >= 56 && load < 0.55 ? 1 : 0;
    }
  }

  function autoTick(dt) {
    if (!showFish) return;
    if (autoCeilT > 0) {                              // sau một lúc, thử nới trần thêm 5%
      autoCeilT -= dt;
      if (autoCeilT <= 0) { autoCeil = Math.min(MAX, autoCeil * 1.05); autoCeilT = 20; }
    }
    let rate = 0, st = autoWarm > 0 ? 'đang đo FPS…' : 'giữ ổn định';
    if (autoCut > 0 && autoCount > autoCut) {
      rate = -Math.max(20, autoCount * 0.6);
      st = 'đang bớt cá';
    } else {
      if (autoCut > 0) { autoCut = 0; autoCeil = autoCount; autoCeilT = 20; }   // chốt mức an toàn
      if (autoMode > 0 && autoCount < Math.min(MAX, autoCeil)) {
        rate = Math.max(10, autoCount * 0.12);
        st = 'đang thêm cá';
      }
    }
    setAutoState(st);
    if (!rate) return;
    autoCount = clamp(autoCount + rate * dt, 1, MAX);
    const n = Math.round(autoCount);
    if (n !== count) setCount(n, true);
  }

  // Sự kiện
  chips.forEach((c) => c.addEventListener('click', () => setCount(Number(c.dataset.n), false)));
  btnAuto.addEventListener('click', () => setAuto(!auto));
  btnPanel.addEventListener('click', () => {
    const hidden = panel.classList.toggle('is-hidden');
    btnPanel.classList.toggle('is-active', !hidden);
    btnPanel.setAttribute('aria-pressed', hidden ? 'false' : 'true');
  });
  btnFish.addEventListener('click', () => {
    showFish = !showFish;
    btnFish.setAttribute('aria-pressed', showFish ? 'true' : 'false');
  });

  // Chặn cuộn / vuốt / phóng to
  const stop = (e) => e.preventDefault();
  document.addEventListener('touchmove', stop, { passive: false });
  document.addEventListener('wheel', stop, { passive: false });
  document.addEventListener('gesturestart', stop);
  document.addEventListener('contextmenu', stop);

  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas);
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 200));

  // Vòng lặp chính
  let last = performance.now(), fpsAcc = 0, fpsTime = 0, t = 0;
  function frame(now) {
    const real = (now - last) / 1000;
    last = now;
    if (real > 0 && real < 0.1) {
      ft = ft ? ft + (real - ft) * 0.05 : real;     // trung bình ~20 khung
      ftF = ftF ? ftF + (real - ftF) * 0.3 : real;  // phản ứng nhanh ~3 khung
      ftN++;
    } else { ft = 0; ftF = 0; ftN = 0; }
    if (real > 0 && real < 0.5) {
      fpsAcc++; fpsTime += real;
      if (t < 1.5) { fpsAcc = 0; fpsTime = 0; }  // bỏ qua giây đầu (trang đang khởi động)
      else if (fpsTime >= 0.5) {
        const r = Math.round(fpsAcc / fpsTime);
        const f = r >= 40 ? TARGET : r;   // làm tròn về 60 (dưới 40 mới hiện số thật)
        fpsText.textContent = String(f);
        fpsText.title = 'FPS thực đo: ' + r;
        fpsAcc = 0; fpsTime = 0;
      }
    }
    const dt = clamp(real, 0, 0.05);
    t += dt;
    if (auto) autoTick(Math.min(real, 0.05));
    const w0 = performance.now();
    if (showFish) update(dt, t);
    draw();
    const w = performance.now() - w0;
    work = work ? work + (w - work) * 0.08 : w;
    if (auto) autoSample(real, w);
    requestAnimationFrame(frame);
  }

  resize();
  setCount(count, true);
  requestAnimationFrame(frame);
})();
