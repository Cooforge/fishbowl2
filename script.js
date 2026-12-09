(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const canvas = $('canvas');
  const bowl = $('bowl');
  const ctx = canvas.getContext('2d', { alpha: false });
  const ui = {
    max: $('maxVal'), cur: $('curVal'), fps: $('fpsVal'),
    auto: $('autoBtn'), pill: $('autoPill'),
    add: $('addBtn'), sub: $('subBtn'), reset: $('resetBtn'),
    rate: $('rateText'), bars: Array.from(document.querySelectorAll('.meter i'))
  };

  /* ---------- Cấu hình ---------- */
  const FRAME = 1000 / 60;      // giới hạn tối đa 60 FPS
  const INIT = 20;              // số cá ban đầu
  const MIN = 5;                // số cá tối thiểu
  const WAIT = 10000;           // ms chờ tối đa để đạt 60 FPS chuẩn; quá hạn vẫn bắt đầu đo (máy yếu)
  const WIN = 500;              // ms mỗi lần đo FPS
  const SIZES = [11, 14, 18];
  const SHADES = ['#ffffff', '#c9c9c9', '#8c8c8c'];
  const FONT = 'ui-monospace,"SF Mono",Menlo,Consolas,"Liberation Mono","Courier New",monospace';
  const LEVELS = [[800, 'Yếu', 1], [3000, 'Trung bình', 2], [10000, 'Mạnh', 3], [Infinity, 'Rất mạnh', 4]];

  const NF = new Intl.NumberFormat('vi-VN');

  /* ---------- Trạng thái ---------- */
  let DPR = 1, W = 1, H = 1;
  let cap = 0, X, Y, VX, VY, T, S;
  let spr = [], sw = [], sh = [];
  let n = INIT, target = INIT, auto = true, growth = 0.2, maxSeen = 0, okMax = 0, cool = 0;
  let t0 = performance.now();
  let ready = false, okRun = 0, tReady = 0;       // ready: đã đạt 60 FPS chuẩn, được phép đo
  let wFrames = 0, wStart = t0, wN = n, fpsNow = 0, dFrames = 0, dTime = 0;
  const shown = { max: 0, cur: 0, fps: 0 };
  let nF = INIT, fpsTarget = 0;                    // nF: số cá dạng thập phân để tăng/giảm đều
  const lastInt = { max: -1, cur: -1, fps: -1 };

  /* ---------- Bộ nhớ cá (mảng số, rất nhẹ) ---------- */
  function ensure(c) {
    if (c <= cap) return;
    const nc = Math.max(c, Math.ceil(cap * 1.5), 256);
    const grow = (A, Ctor) => { const B = new Ctor(nc); if (A) B.set(A); return B; };
    X = grow(X, Float32Array); Y = grow(Y, Float32Array);
    VX = grow(VX, Float32Array); VY = grow(VY, Float32Array);
    T = grow(T, Float32Array); S = grow(S, Uint8Array);
    cap = nc;
  }

  function spawn(i) {
    const v = (Math.random() * 9) | 0;
    const sp = (0.5 + Math.random() * 1.5) * DPR;
    S[i] = v;
    X[i] = Math.random() * Math.max(1, W - sw[v]);
    Y[i] = Math.random() * Math.max(1, H - sh[v]);
    VX[i] = (Math.random() < 0.5 ? -1 : 1) * sp;
    VY[i] = (Math.random() - 0.5) * sp * 0.6;
    T[i] = 60 + Math.random() * 200;
  }

  /* ---------- Vẽ sẵn con cá ký tự ---------- */
  function sprite(font, color, right) {
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    const px = font * DPR;
    g.font = px + 'px ' + FONT;
    const cw = g.measureText('M').width, lh = px * 1.1;
    c.width = Math.ceil(cw * 7) + 2;
    c.height = Math.ceil(lh * 2) + 2;
    g.font = px + 'px ' + FONT;
    g.fillStyle = color;
    g.textBaseline = 'top';
    const rows = right ? ['    __', '><(((°>'] : [' __', '<°)))><'];
    rows.forEach((s, r) => {
      for (let i = 0; i < s.length; i++) {
        if (s[i] !== ' ') g.fillText(s[i], i * cw + 1, r * lh + 1);
      }
    });
    return c;
  }

  function buildSprites() {
    const R = [], L = [];
    SIZES.forEach((f) => SHADES.forEach((col) => {
      R.push(sprite(f, col, true));
      L.push(sprite(f, col, false));
    }));
    spr = R.concat(L);
    sw = R.map((c) => c.width);
    sh = R.map((c) => c.height);
  }

  /* ---------- Kích thước bể ---------- */
  function resize() {
    const d = Math.min(window.devicePixelRatio || 1, 2);
    if (d !== DPR || !spr.length) {
      const k = d / DPR;
      for (let i = 0; i < n; i++) { X[i] *= k; Y[i] *= k; VX[i] *= k; VY[i] *= k; }
      DPR = d;
      buildSprites();
    }
    W = canvas.width = Math.max(1, Math.round(bowl.clientWidth * DPR));
    H = canvas.height = Math.max(1, Math.round(bowl.clientHeight * DPR));
  }

  /* ---------- Đánh giá thiết bị ---------- */
  function rate(now) {
    let txt = 'Đang đo…', lv = 0;
    if (!ready) txt = 'Chờ 60 FPS…';
    else if (now - tReady > 3000 && okMax > 0) {
      const l = LEVELS.find((x) => okMax < x[0]);
      txt = l[1]; lv = l[2];
    }
    if (ui.rate.textContent !== txt) ui.rate.textContent = txt;
    ui.bars.forEach((b, i) => b.classList.toggle('on', i < lv));
  }

  /* ---------- Auto: tăng / giữ / giảm theo FPS ---------- */
  function windowEnd(now) {
    const el = now - wStart;
    if (el > WIN * 3 || document.hidden) {
      wFrames = 0; wStart = now; wN = n; dFrames = 0; dTime = 0;
      return;
    }
    fpsNow = Math.min(60, wFrames * 1000 / el);

    // FPS hiển thị: trung bình 1 giây, chỉ đổi số khi lệch từ 2 trở lên → không nhảy liên tục
    dFrames += wFrames; dTime += el;
    if (dTime >= 1000) {
      const r = Math.min(60, Math.round(dFrames * 1000 / dTime));
      if (fpsTarget === 0 || Math.abs(r - fpsTarget) >= 2) fpsTarget = r;
      dFrames = 0; dTime = 0;
    }

    if (!ready) {
      okRun = fpsNow >= 58 ? okRun + 1 : 0;       // chờ 60 FPS chuẩn, ổn định 1,5 giây
      if (okRun >= 3 || now - t0 > WAIT) { ready = true; tReady = now; }
    } else {
      if (fpsNow >= 50 && wN > okMax) okMax = wN;   // mức cá máy chịu được (dùng để đánh giá)
      if (auto) {
        if (cool > 0) {
          cool--;                                   // chờ cá giảm xong (từ từ) rồi mới đo lại
        } else if (fpsNow < 30) {                   // chỉ khi giật dữ dội nhất mới giảm cá
          target = Math.max(MIN, Math.floor(n * Math.max(0.4, Math.sqrt(fpsNow / 60)) * 0.98));
          growth = Math.max(0.03, growth * 0.6);
          cool = 3;
        } else if (fpsNow >= 57) {                  // FPS ổn định → tăng cá
          growth = Math.min(0.2, growth + 0.005);
          if (n >= target * 0.97) target = Math.ceil(n * (1 + growth)) + 1;
        } else if (target > n) {                    // lag nhẹ / lag mạnh → giữ nguyên, không giảm
          target = n;
        }
      }
    }
    wFrames = 0; wStart = now; wN = n;
    rate(now);
  }

  /* ---------- Số nhảy mượt ---------- */
  function show(key, v, dt, up, down) {
    let c = shown[key];
    const tau = v >= c ? (up || 180) : (down || up || 180);   // tăng nhanh, giảm từ từ
    c += (v - c) * (1 - Math.exp(-dt / tau));
    if (Math.abs(v - c) < 0.5) c = v;
    shown[key] = c;
    const r = Math.round(c);
    if (r !== lastInt[key]) {
      lastInt[key] = r;
      ui[key].textContent = NF.format(r);
    }
  }

  /* ---------- Vòng lặp chính (tối đa 60 FPS) ---------- */
  let last = 0, next = 0;
  function loop(t) {
    requestAnimationFrame(loop);
    if (t + 4 < next) return;                       // bỏ khung thừa trên màn hình 90/120/144Hz
    const raw = t - last;
    const dt = Math.min(raw, 50);
    last = t;
    next = (t - next > FRAME) ? t + FRAME : next + FRAME;
    const k = dt / FRAME;

    // số cá trượt đều về mục tiêu (mỗi khung hình đổi một ít, không nhảy cục)
    if (nF !== target) {
      nF += (target - nF) * (1 - Math.exp(-dt / (nF < target ? 110 : 500)));
      if (Math.abs(target - nF) < 0.5) nF = target;
      const old = n;
      n = Math.round(nF);
      if (n > old) { ensure(n); for (let i = old; i < n; i++) spawn(i); }
    }
    if (n > maxSeen) maxSeen = n;                   // con cá nhiều nhất = đỉnh thật sự

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    for (let i = 0; i < n; i++) {
      const v = S[i];
      let x = X[i] + VX[i] * k, y = Y[i] + VY[i] * k;
      const mx = W - sw[v], my = H - sh[v];
      if (x < 0) { x = 0; VX[i] = Math.abs(VX[i]); }
      else if (x > mx) { x = mx; VX[i] = -Math.abs(VX[i]); }
      if (y < 0) { y = 0; VY[i] = Math.abs(VY[i]); }
      else if (y > my) { y = my; VY[i] = -Math.abs(VY[i]); }
      if ((T[i] -= k) <= 0) {                       // đổi hướng bơi
        const sp = (0.5 + Math.random() * 1.5) * DPR;
        VX[i] = (Math.random() < 0.5 ? -1 : 1) * sp;
        VY[i] = (Math.random() - 0.5) * sp * 0.6;
        T[i] = 60 + Math.random() * 200;
      }
      X[i] = x; Y[i] = y;
      ctx.drawImage(spr[(VX[i] > 0 ? 0 : 9) + v], x | 0, y | 0);
    }

    wFrames++;
    if (t - wStart >= WIN) windowEnd(t);
    const sd = Math.min(raw, 250);                  // số hiển thị đi theo thời gian thật, không chậm theo khung lag
    show('max', maxSeen, sd, 90, 450);
    show('cur', n, sd, 90, 450);
    show('fps', fpsTarget, sd, 360);   // FPS đổi số chậm bằng ½ tốc độ (x0,5)
  }

  /* ---------- Nút bấm ---------- */
  function setAuto(v) {
    auto = v;
    ui.auto.classList.toggle('on', v);
    ui.auto.setAttribute('aria-pressed', String(v));
    ui.pill.textContent = v ? 'BẬT' : 'TẮT';
    if (v) growth = Math.max(growth, 0.06); else target = n;
  }
  const step = () => Math.max(10, Math.ceil(n * 0.1));

  ui.auto.addEventListener('click', () => setAuto(!auto));
  ui.add.addEventListener('click', () => { setAuto(false); target = n + step(); });
  ui.sub.addEventListener('click', () => { setAuto(false); target = Math.max(MIN, n - step()); });
  ui.reset.addEventListener('click', () => {
    n = target = nF = INIT; maxSeen = 0; okMax = 0; cool = 0; growth = 0.2;
    t0 = performance.now(); ready = false; okRun = 0;
    setAuto(true);
  });

  /* ---------- Chặn cuộn / zoom ---------- */
  const stop = (e) => e.preventDefault();
  document.addEventListener('touchmove', stop, { passive: false });
  document.addEventListener('wheel', stop, { passive: false });
  document.addEventListener('gesturestart', stop);
  document.addEventListener('contextmenu', stop);

  /* ---------- Khởi động ---------- */
  ensure(INIT);
  resize();
  for (let i = 0; i < n; i++) spawn(i);
  setAuto(true);
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(bowl);
  else window.addEventListener('resize', resize);
  requestAnimationFrame(loop);
})();
