(() => {
  const RELEASE_BASE = 'https://github.com/ThanhPham99/termewnal/releases/download/v1.0.0';
  const PACKAGES = {
    linux: {
      label: 'Download for Linux',
      href: `${RELEASE_BASE}/termewnal_1.0.0_amd64.deb`,
    },
    windows: {
      label: 'Download for Windows',
      href: `${RELEASE_BASE}/termewnal-1.0.0-windows-x86_64-setup.exe`,
    },
  };

  function detectClientOs() {
    const platform =
      (navigator.userAgentData && navigator.userAgentData.platform) ||
      navigator.platform ||
      navigator.userAgent ||
      '';
    return /win/i.test(platform) ? 'windows' : 'linux';
  }

  function applyHeroPlatform() {
    const heroBtn = document.getElementById('hero-download');
    const heroLabel = document.querySelector('[data-hero-cta-label]');
    if (!heroBtn || !heroLabel) return;
    const os = detectClientOs();
    const pkg = PACKAGES[os] || PACKAGES.linux;
    heroBtn.href = pkg.href;
    heroLabel.textContent = pkg.label;
  }

  function initThemeToggle() {
    const meta = document.querySelector('meta[name="color-scheme"]');
    const btn = document.querySelector('[data-theme-toggle]');
    if (!meta || !btn) return;
    const mql = window.matchMedia('(prefers-color-scheme: dark)');

    function applyMode(stored) {
      if (stored === 'light' || stored === 'dark') {
        meta.content = stored;
        document.documentElement.dataset.mode = stored;
      } else {
        meta.content = 'light dark';
        delete document.documentElement.dataset.mode;
      }
      const rendered = stored || (mql.matches ? 'dark' : 'light');
      btn.setAttribute(
        'aria-label',
        rendered === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
      );
    }

    function readStored() {
      try {
        const val = localStorage.getItem('termewnal.mode');
        return val === 'light' || val === 'dark' ? val : null;
      } catch {
        return null;
      }
    }

    applyMode(readStored());

    btn.addEventListener('click', () => {
      const currentStored = readStored();
      const sys = mql.matches ? 'dark' : 'light';
      const rendered = currentStored || sys;
      const target = rendered === 'dark' ? 'light' : 'dark';
      let nextStored = null;
      if (target !== sys) {
        nextStored = target;
        try {
          localStorage.setItem('termewnal.mode', nextStored);
        } catch {}
      } else {
        try {
          localStorage.removeItem('termewnal.mode');
        } catch {}
      }
      applyMode(nextStored);
    });

    mql.addEventListener('change', () => {
      if (!readStored()) {
        applyMode(null);
      }
    });

    window.addEventListener('storage', (e) => {
      if (e.key === 'termewnal.mode') {
        applyMode(readStored());
      }
    });
  }

  function initAdaptiveNav() {
    const header = document.querySelector('[data-header]');
    const inner = document.querySelector('[data-header-inner]');
    const menu = document.querySelector('[data-menu]');
    if (!header || !inner || !menu) return;

    let lastHeaderWidth = 0;

    function measure(force) {
      const w = inner.clientWidth;
      const currentlyWide = header.classList.contains('is-wide');
      if (!force && !currentlyWide && w <= lastHeaderWidth) {
        lastHeaderWidth = w;
        return;
      }
      lastHeaderWidth = w;

      const wasOpen = menu.matches(':popover-open') || menu.classList.contains(':popover-open');
      header.classList.add('is-measuring', 'is-wide');
      menu.removeAttribute('popover');

      const fits = inner.scrollWidth <= inner.clientWidth + 1;
      header.classList.toggle('is-wide', fits);
      if (!fits) {
        menu.setAttribute('popover', 'auto');
        if (wasOpen && typeof menu.showPopover === 'function') {
          try {
            menu.showPopover();
          } catch {}
        }
      }

      requestAnimationFrame(() => {
        header.classList.remove('is-measuring');
      });
    }

    menu.addEventListener('click', (e) => {
      if (e.target.closest('a') && menu.hasAttribute('popover')) {
        if (typeof menu.hidePopover === 'function') {
          try {
            menu.hidePopover();
          } catch {}
        }
      }
    });

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => measure(false));
      ro.observe(inner);
      ro.observe(menu);
    }
    window.addEventListener('resize', () => measure(true), { passive: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => measure(true)).catch(() => {});
    }
    measure(true);
  }

  function initAsciiField() {
    const hero = document.querySelector('.hero');
    const canvas = document.querySelector('[data-ascii-field]');
    const copyEl = document.querySelector('.stage-copy');
    const captionEl = document.querySelector('.frame-caption');
    const frameEl = document.querySelector('.product-frame');
    if (!hero || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const CELL_W = 8;
    const CELL_H = 16;
    const RAMP = ' .:-=+*#%@';
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const schemeQuery = window.matchMedia('(prefers-color-scheme: dark)');

    let cols = 0;
    let rows = 0;
    let dpr = 1;
    let colors = [];
    let fontFamily = 'ui-monospace, monospace';
    let clearBoxes = [];
    let frameBox = null;
    let pointer = { x: -1, y: -1, active: false };
    let visible = true;
    let timer = 0;
    let phase = 0;
    let lastDraw = 0;

    function readTokens() {
      const cs = getComputedStyle(document.documentElement);
      colors = [
        cs.getPropertyValue('--color-glyph-1').trim(),
        cs.getPropertyValue('--color-glyph-2').trim(),
        cs.getPropertyValue('--color-glyph-3').trim(),
        cs.getPropertyValue('--color-glyph-4').trim(),
        cs.getPropertyValue('--color-glyph-5').trim(),
      ];
      const mono = cs.getPropertyValue('--font-outlier').trim();
      if (mono) fontFamily = mono;
    }

    function padBox(el, heroRect, pxPad, pyPad) {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        left: r.left - heroRect.left - pxPad,
        top: r.top - heroRect.top - pyPad,
        right: r.right - heroRect.left + pxPad,
        bottom: r.bottom - heroRect.top + pyPad,
      };
    }

    function layout() {
      const rect = hero.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      cols = Math.ceil(rect.width / CELL_W);
      rows = Math.ceil(rect.height / CELL_H);
      clearBoxes = [
        padBox(copyEl, rect, 18, 16),
        padBox(captionEl, rect, 14, 12),
      ].filter(Boolean);
      frameBox = padBox(frameEl, rect, 12, 10);
      readTokens();
    }

    function hash2(x, y) {
      let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
      n = (n ^ (n >>> 13)) >>> 0;
      n = Math.imul(n, 1274126177) >>> 0;
      return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
    }

    function noise(x, y) {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const xf = x - xi;
      const yf = y - yi;
      const u = xf * xf * (3 - 2 * xf);
      const v = yf * yf * (3 - 2 * yf);
      const a = hash2(xi, yi);
      const b = hash2(xi + 1, yi);
      const c = hash2(xi, yi + 1);
      const d = hash2(xi + 1, yi + 1);
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    }

    function boxDistance(px, py, b) {
      const dx = px < b.left ? b.left - px : px > b.right ? px - b.right : 0;
      const dy = py < b.top ? b.top - py : py > b.bottom ? py - b.bottom : 0;
      return Math.hypot(dx, dy);
    }

    function drawFrame() {
      if (!cols || !rows) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
      ctx.font = `12px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const w = cols * CELL_W;
      const h = rows * CELL_H;
      const isNarrow = w < 900;
      const stageLeft = frameBox ? frameBox.left : w * 0.44;
      const copyRight = clearBoxes[0] ? clearBoxes[0].right : w * 0.34;
      const seamX = (copyRight + stageLeft) * 0.5;
      const midY = h * 0.5;

      for (let r = 0; r < rows; r++) {
        const py = r * CELL_H + CELL_H * 0.5;
        if (isNarrow && frameBox && py >= frameBox.top) {
          continue;
        }

        // Continuous central horizontal envelope peaking across the middle corridor rather than disconnected edge bars
        const dyNorm = (py - midY) / Math.max(180, h * 0.36);
        const verticalBell = Math.exp(-(dyNorm * dyNorm));
        if (verticalBell < 0.08) continue;

        const isStreamRow = r % 2 === 0;

        for (let c = 0; c < cols; c++) {
          const px = c * CELL_W + CELL_W * 0.5;

          if (frameBox && px >= frameBox.left && px <= frameBox.right && py >= frameBox.top && py <= frameBox.bottom) {
            continue;
          }

          let textFade = 1;
          for (const b of clearBoxes) {
            const dist = boxDistance(px, py, b);
            if (dist <= 0) {
              textFade = 0;
              break;
            }
            if (dist < 24) {
              textFade = Math.min(textFade, (dist / 24) * 0.45);
            }
          }
          if (textFade <= 0.04) continue;

          // Keep field centered cleanly along the transition band entering the app frame
          const containerSpan = isNarrow
            ? 1
            : Math.min(1, Math.max(0, (px - 24) / 140)) * Math.min(1, Math.max(0, (w - 32 - px) / 160));
          const corridorDx = (px - (seamX + 18)) / (isNarrow ? 160 : 260);
          const corridorBell = isNarrow
            ? (px > w * 0.48 ? 0.55 : 0.12)
            : Math.exp(-(corridorDx * corridorDx)) * 0.9 + 0.16;

          const frameHalo = frameBox ? Math.min(1, boxDistance(px, py, frameBox) / 20) : 1;
          const n1 = noise(c * 0.09 - phase * 0.6, r * 0.24);
          const n2 = noise(c * 0.2 - phase * 1.0, r * 0.48 + 5.7);

          let v = (n1 * 0.62 + n2 * 0.38) * verticalBell * corridorBell * containerSpan;
          if (isStreamRow) v *= 1.18;
          v *= 0.35 + 0.65 * frameHalo;

          if (pointer.active) {
            const pd = Math.hypot(px - pointer.x, py - pointer.y);
            if (pd < 110) {
              v += (1 - pd / 110) * 0.32;
            }
          }

          v *= textFade;
          if (v < 0.14) continue;

          const norm = Math.min(1, (v - 0.14) / 0.66);
          const charIdx = Math.min(RAMP.length - 1, Math.max(1, Math.floor(norm * (RAMP.length - 1))));
          const ch = RAMP[charIdx];
          if (ch === ' ') continue;

          let colorIdx = 0;
          if (norm > 0.78) colorIdx = 4;
          else if (norm > 0.56) colorIdx = 3;
          else if (norm > 0.36) colorIdx = 2;
          else if (norm > 0.18) colorIdx = 1;

          ctx.fillStyle = colors[colorIdx] || colors[0];
          ctx.fillText(ch, px, py);
        }
      }

      hero.classList.add('has-field');
    }

    function tick(now) {
      if (!visible || reduceMotion.matches) {
        timer = 0;
        return;
      }
      if (now - lastDraw >= 33) {
        phase += 0.04;
        lastDraw = now;
        drawFrame();
      }
      timer = requestAnimationFrame(tick);
    }

    function start() {
      if (timer || reduceMotion.matches || !visible) return;
      lastDraw = performance.now();
      timer = requestAnimationFrame(tick);
    }

    function stop() {
      if (timer) {
        cancelAnimationFrame(timer);
        timer = 0;
      }
    }

    hero.addEventListener('pointermove', (e) => {
      const rect = hero.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.active = true;
      if (reduceMotion.matches) drawFrame();
    }, { passive: true });

    hero.addEventListener('pointerleave', () => {
      pointer.active = false;
      if (reduceMotion.matches) drawFrame();
    });

    if (typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver((entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
        if (visible) start();
        else stop();
      });
      io.observe(hero);
    }

    const mo = new MutationObserver(() => {
      readTokens();
      drawFrame();
    });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
    schemeQuery.addEventListener('change', () => {
      readTokens();
      drawFrame();
    });
    reduceMotion.addEventListener('change', () => {
      stop();
      drawFrame();
      start();
    });
    window.addEventListener('resize', () => {
      layout();
      drawFrame();
    }, { passive: true });

    layout();
    drawFrame();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        layout();
        drawFrame();
      }).catch(() => {});
    }
    start();
  }

  function initSwitcher() {
    document.querySelectorAll('[data-switch]').forEach((root) => {
      const tabs = [...root.querySelectorAll('[role="tab"]')];
      const panels = tabs
        .map((tab) => document.getElementById(tab.getAttribute('aria-controls')))
        .filter(Boolean);
      if (!tabs.length || tabs.length !== panels.length) return;

      function activate(nextIdx, moveFocus) {
        tabs.forEach((tab, i) => {
          const active = i === nextIdx;
          tab.setAttribute('aria-selected', active ? 'true' : 'false');
          tab.setAttribute('tabindex', active ? '0' : '-1');
          panels[i].hidden = !active;
        });
        if (moveFocus) tabs[nextIdx].focus();
      }

      tabs.forEach((tab, idx) => {
        tab.addEventListener('click', () => activate(idx, false));
        tab.addEventListener('keydown', (e) => {
          let next = null;
          if (e.key === 'ArrowRight') next = (idx + 1) % tabs.length;
          else if (e.key === 'ArrowLeft') next = (idx - 1 + tabs.length) % tabs.length;
          else if (e.key === 'Home') next = 0;
          else if (e.key === 'End') next = tabs.length - 1;
          if (next === null) return;
          e.preventDefault();
          activate(next, true);
        });
      });

      const initial = Math.max(0, tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true'));
      activate(initial, false);
    });
  }

  function initCopyControls() {
    const timers = new WeakMap();

    function fallbackCopy(text) {
      return new Promise((resolve, reject) => {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          const ok = document.execCommand('copy');
          document.body.removeChild(ta);
          ok ? resolve() : reject(new Error('copy failed'));
        } catch (err) {
          document.body.removeChild(ta);
          reject(err);
        }
      });
    }

    function writeClipboard(text) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
      }
      return fallbackCopy(text);
    }

    document.querySelectorAll('[data-copy-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-copy-target');
        const targetEl = targetId && document.getElementById(targetId);
        const statusEl = targetId && document.querySelector(`[data-copy-status="${targetId}"]`);
        if (!targetEl) return;
        const text = targetEl.textContent.trim();
        writeClipboard(text)
          .then(() => {
            if (!statusEl) return;
            statusEl.textContent = 'Copied';
            clearTimeout(timers.get(statusEl));
            timers.set(statusEl, setTimeout(() => { statusEl.textContent = ''; }, 2000));
          })
          .catch(() => {
            if (statusEl) statusEl.textContent = 'Select text';
          });
      });
    });
  }

  applyHeroPlatform();
  initThemeToggle();
  initAdaptiveNav();
  initAsciiField();
  initSwitcher();
  initCopyControls();
})();
