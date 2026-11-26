/**
 * Dark Mode for Google Docs & Sheets — Canvas Hook
 *
 * Runs in the MAIN world execution context at document_start:
 *   1. Google Docs (.kix-canvas-tile-content):
 *      Pre-inverts user images in drawImage so the page's CSS invert() filter
 *      restores photos to their natural colors.
 *   2. Google Sheets (#waffle-grid-container):
 *      In Smart Inversion (targeted) mode, #waffle-grid-container is kept free
 *      of lossy CSS invert/hue-rotate filters so saturated cell colors never
 *      shift or clip. Instead, neutral white/light-grey grid backgrounds,
 *      gridlines, and default dark text on uncolored cells are mapped to dark
 *      mode directly in Canvas2D while preserving 100% original cell & text colors!
 */

(function () {
  'use strict';

  if (window.__gdocs_dark_canvas_hook_installed__) return;
  window.__gdocs_dark_canvas_hook_installed__ = true;

  const INVERT_FILTER = 'invert(1) hue-rotate(180deg)';
  const isSheetsApp = () =>
    typeof location !== 'undefined' &&
    typeof location.pathname === 'string' &&
    location.pathname.indexOf('/spreadsheets/') === 0;

  let isDarkTargeted = false;

  // Synchronously prime state at document_start before Google Sheets' first paint
  try {
    const cachedMode = localStorage.getItem('__gdocs_dark_mode__');
    if (cachedMode === 'targeted') {
      isDarkTargeted = true;
      if (document.documentElement) {
        document.documentElement.classList.add('gdocs-dark-targeted');
      }
    } else if (cachedMode === 'filter' && document.documentElement) {
      document.documentElement.classList.add('gdocs-dark-filter');
    }
  } catch (e) {
    // Ignore restricted storage environments
  }

  function updateState() {
    const root = document.documentElement;
    isDarkTargeted = !!(root && root.classList.contains('gdocs-dark-targeted'));
  }

  const observer = new MutationObserver(updateState);
  if (document.documentElement) {
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    updateState();
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      observer.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['class'],
      });
      updateState();
    });
  }

  window.addEventListener('gdocs-dark-refresh-tiles', () => {
    updateState();
    requestRepaint();
  });

  function requestRepaint() {
    window.dispatchEvent(new Event('resize'));

    // Closure's ViewportSizeMonitor ignores resize events unless clientWidth changes.
    // Report a 1px delta synchronously during one resize dispatch, then restore.
    if (isSheetsApp() && document.documentElement && typeof Element !== 'undefined') {
      const docEl = document.documentElement;
      const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'clientWidth');
      if (desc && typeof desc.get === 'function') {
        try {
          Object.defineProperty(docEl, 'clientWidth', {
            configurable: true,
            get: () => Math.max(0, desc.get.call(docEl) - 1),
          });
          window.dispatchEvent(new Event('resize'));
        } catch (e) {
          // Ignore if non-configurable
        } finally {
          delete docEl.clientWidth;
        }
        window.dispatchEvent(new Event('resize'));
      }
    }
  }

  // ── Canvas Classification ──────────────────────────────────────────────
  function isDocsCanvas(canvas) {
    if (!canvas) return false;
    if (canvas.classList && canvas.classList.contains('kix-canvas-tile-content')) {
      return true;
    }
    const className = canvas.className;
    return typeof className === 'string' && className.indexOf('kix-canvas') !== -1;
  }

  function isSheetsGridCanvas(canvas) {
    if (!canvas || !isSheetsApp()) return false;
    if (typeof canvas.closest === 'function') {
      if (canvas.closest('.waffle-embedded-object-container, .waffle-embedded-object-overlay')) {
        return false;
      }
      if (canvas.closest('#waffle-grid-container, .grid4-inner-container, .grid-table-container, #docs-editor')) {
        return true;
      }
    }
    // Support offscreen tile buffers if Sheets pre-renders cells before blitting
    if (canvas.isConnected === false && canvas.width > 20 && canvas.height > 20) {
      return true;
    }
    return false;
  }

  function isGoogleSprite(source) {
    return (
      typeof HTMLImageElement !== 'undefined' &&
      source instanceof HTMLImageElement &&
      !!source.src &&
      /gstatic\.com\/.*sprite/i.test(source.src)
    );
  }

  function isUserMedia(source) {
    if (!source) return false;

    if (
      source instanceof HTMLCanvasElement ||
      (typeof OffscreenCanvas !== 'undefined' && source instanceof OffscreenCanvas)
    ) {
      return false;
    }

    if (source instanceof HTMLImageElement) {
      return !isGoogleSprite(source);
    }

    if (typeof SVGImageElement !== 'undefined' && source instanceof SVGImageElement) {
      return true;
    }

    if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
      return true;
    }

    if (typeof ImageBitmap !== 'undefined' && source instanceof ImageBitmap) {
      return true;
    }

    return false;
  }

  // ── Fast Cached CSS Color Parser ───────────────────────────────────────
  const colorCache = new Map();

  function parseHexChannel(hex) {
    return parseInt(hex, 16);
  }

  function parseColor(style) {
    if (typeof style !== 'string') return null;
    const cached = colorCache.get(style);
    if (cached !== undefined) return cached;

    const s = style.trim().toLowerCase();
    let r = 0, g = 0, b = 0, a = 1;
    let valid = false;

    if (s.charCodeAt(0) === 35 /* '#' */) {
      if (s.length === 7 || s.length === 9) {
        r = parseHexChannel(s.slice(1, 3));
        g = parseHexChannel(s.slice(3, 5));
        b = parseHexChannel(s.slice(5, 7));
        if (s.length === 9) a = parseHexChannel(s.slice(7, 9)) / 255;
        valid = !(Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a));
      } else if (s.length === 4 || s.length === 5) {
        r = parseHexChannel(s[1] + s[1]);
        g = parseHexChannel(s[2] + s[2]);
        b = parseHexChannel(s[3] + s[3]);
        if (s.length === 5) a = parseHexChannel(s[4] + s[4]) / 255;
        valid = !(Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a));
      }
    } else if (s.startsWith('rgb')) {
      const m = s.match(
        /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d*\.?\d+))?\s*\)$/
      );
      if (m) {
        r = Math.min(255, Math.round(Number(m[1])));
        g = Math.min(255, Math.round(Number(m[2])));
        b = Math.min(255, Math.round(Number(m[3])));
        a = m[4] !== undefined ? Math.max(0, Math.min(1, Number(m[4]))) : 1;
        valid = true;
      }
    } else if (s === 'white') {
      r = 255; g = 255; b = 255; a = 1; valid = true;
    } else if (s === 'black') {
      r = 0; g = 0; b = 0; a = 1; valid = true;
    } else if (s === 'transparent') {
      r = 0; g = 0; b = 0; a = 0; valid = true;
    }

    const parsed = valid
      ? {
          r,
          g,
          b,
          a,
          max: Math.max(r, g, b),
          min: Math.min(r, g, b),
          chroma: Math.max(r, g, b) - Math.min(r, g, b),
          lum: 0.2126 * r + 0.7152 * g + 0.0722 * b,
        }
      : null;

    if (colorCache.size > 2000) colorCache.clear();
    colorCache.set(style, parsed);
    return parsed;
  }

  // ── Coordinate & Preserved-Cell Tracking (Painter's Algorithm) ─────────
  function toDeviceRect(ctx, x, y, w, h) {
    const rx = w < 0 ? x + w : x;
    const ry = h < 0 ? y + h : y;
    const rw = Math.abs(w);
    const rh = Math.abs(h);
    if (typeof ctx.getTransform === 'function') {
      const m = ctx.getTransform();
      const p1x = m.a * rx + m.c * ry + m.e;
      const p1y = m.b * rx + m.d * ry + m.f;
      const p2x = m.a * (rx + rw) + m.c * (ry + rh) + m.e;
      const p2y = m.b * (rx + rw) + m.d * (ry + rh) + m.f;
      return {
        x1: Math.min(p1x, p2x),
        y1: Math.min(p1y, p2y),
        x2: Math.max(p1x, p2x),
        y2: Math.max(p1y, p2y),
      };
    }
    return { x1: rx, y1: ry, x2: rx + rw, y2: ry + rh };
  }

  function clampToClip(ctx, box) {
    const clip = ctx.__currentClip;
    if (!clip) return box;
    const x1 = Math.max(box.x1, clip.x1);
    const y1 = Math.max(box.y1, clip.y1);
    const x2 = Math.min(box.x2, clip.x2);
    const y2 = Math.min(box.y2, clip.y2);
    if (x2 <= x1 || y2 <= y1) return null;
    return { x1, y1, x2, y2 };
  }

  let sharedGridRects = [];

  function getRectStore(ctx) {
    if (
      ctx.canvas &&
      ctx.canvas.isConnected &&
      typeof ctx.canvas.closest === 'function' &&
      ctx.canvas.closest('#waffle-grid-container, .grid4-inner-container, .grid-table-container')
    ) {
      return sharedGridRects;
    }
    if (!ctx.__paintRects) ctx.__paintRects = [];
    return ctx.__paintRects;
  }

  function recordCellFill(ctx, rawBox, preserved) {
    const box = clampToClip(ctx, rawBox);
    if (!box) return;

    const cw = ctx.canvas ? ctx.canvas.width : 0;
    const ch = ctx.canvas ? ctx.canvas.height : 0;
    const bw = box.x2 - box.x1;
    const bh = box.y2 - box.y1;

    const rects = getRectStore(ctx);

    // Full-viewport dark clear resets tracked colored rects
    if (!preserved && cw > 0 && ch > 0 && bw >= cw * 0.8 && bh >= ch * 0.8) {
      rects.length = 0;
      return;
    }

    // Prune any older rects completely covered by this new rect
    let overlapsPreserved = false;
    for (let i = rects.length - 1; i >= 0; i--) {
      const r = rects[i];
      if (box.x1 <= r.x1 && box.x2 >= r.x2 && box.y1 <= r.y1 && box.y2 >= r.y2) {
        rects.splice(i, 1);
      } else if (r.preserved && box.x1 < r.x2 && box.x2 > r.x1 && box.y1 < r.y2 && box.y2 > r.y1) {
        overlapsPreserved = true;
      }
    }

    if (preserved) {
      if (rects.length > 2500) rects.splice(0, 500);
      rects.push({ x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2, preserved: true });
    } else if (overlapsPreserved) {
      if (rects.length > 2500) rects.splice(0, 500);
      rects.push({ x1: box.x1, y1: box.y1, x2: box.x2, y2: box.y2, preserved: false });
    }
  }

  function isOnPreservedCell(ctx, x, y) {
    const rects = getRectStore(ctx);
    if (!rects || rects.length === 0) return false;

    let lx = x;
    let ly = y;
    const align = ctx.textAlign;
    if (align === 'right' || align === 'end') lx -= 2;
    else if (align !== 'center') lx += 2;

    const baseline = ctx.textBaseline;
    if (baseline === 'top' || baseline === 'hanging') ly += 3;
    else if (baseline !== 'middle') ly -= 3;

    let px = lx;
    let py = ly;
    if (typeof ctx.getTransform === 'function') {
      const m = ctx.getTransform();
      px = m.a * lx + m.c * ly + m.e;
      py = m.b * lx + m.d * ly + m.f;
    }

    for (let i = rects.length - 1; i >= 0; i--) {
      const r = rects[i];
      if (px >= r.x1 - 1 && px <= r.x2 + 1 && py >= r.y1 - 1 && py <= r.y2 + 1) {
        return r.preserved;
      }
    }
    return false;
  }

  // ── Sheets Color Mapping Helpers ───────────────────────────────────────
  function mapNeutralLineColor(c) {
    if (!c || c.a < 0.25 || c.chroma > 14) return null;
    if (c.lum >= 180) return '#2c2c38'; // Default light-grey gridlines
    if (c.lum <= 80) return '#4e4e62';  // Explicit black cell borders (visible on dark & colored cells)
    return '#424254';                   // Frozen row/col dividers & header borders
  }

  function mapDarkCellTextColor(c) {
    if (!c || c.a === 0) return null;
    // Neutral black / dark-grey text on a darkened cell -> crisp light text
    if (c.chroma <= 18) {
      if (c.lum >= 165) return null;
      const v = Math.min(242, Math.max(195, Math.round(238 - c.lum * 0.3)));
      const b = Math.min(250, v + 8);
      return c.a < 1 ? `rgba(${v}, ${v}, ${b}, ${c.a})` : `rgb(${v}, ${v}, ${b})`;
    }
    // Colored text: preserve original color, gently lifting only very dark blues/purples for readability on #141418
    if (c.lum < 45) {
      const lift = (ch) => Math.min(255, Math.round(ch + (255 - ch) * 0.38));
      const nr = lift(c.r), ng = lift(c.g), nb = lift(c.b);
      return c.a < 1 ? `rgba(${nr}, ${ng}, ${nb}, ${c.a})` : `rgb(${nr}, ${ng}, ${nb})`;
    }
    return null;
  }

  function resolveAreaFill(ctx, devBox, c) {
    if (!c || c.a < 0.5) return null; // Leave translucent selection highlights untouched

    const pw = devBox.x2 - devBox.x1;
    const ph = devBox.y2 - devBox.y1;

    // 1px-3px horizontal/vertical lines drawn via fillRect
    if ((pw <= 3 && ph > 6) || (ph <= 3 && pw > 6)) {
      return mapNeutralLineColor(c);
    }

    // Default neutral white / light-grey cell & header fills -> Dark mode!
    if (c.chroma <= 14 && c.min >= 210) {
      recordCellFill(ctx, devBox, false);
      if (c.lum >= 252) return '#141418'; // Uncolored cell background
      if (c.lum >= 235) return '#1c1c24'; // Row/column header bar (#f8f9fa / #f3f3f3)
      return '#262632';                   // Selected/active neutral header (#e8eaed / #dadce0)
    }

    // Colored cell fills (#ffff00, #00ffff, #ff0000, #00ff00, #ff9900, #a4c2f4, etc.)
    // OR intentionally dark neutral fills (#333333, #000000) -> Keep 100% original color!
    if (pw > 3 && ph > 3) {
      recordCellFill(ctx, devBox, true);
    }
    return null;
  }

  // ── Prototype Hooks ────────────────────────────────────────────────────
  const proto = CanvasRenderingContext2D.prototype;
  const origSave = proto.save;
  const origRestore = proto.restore;
  const origBeginPath = proto.beginPath;
  const origRect = proto.rect;
  const origMoveTo = proto.moveTo;
  const origLineTo = proto.lineTo;
  const origClip = proto.clip;
  const origClearRect = proto.clearRect;
  const origFillRect = proto.fillRect;
  const origFill = proto.fill;
  const origStrokeRect = proto.strokeRect;
  const origStroke = proto.stroke;
  const origFillText = proto.fillText;
  const origStrokeText = proto.strokeText;
  const origDrawImage = proto.drawImage;

  function expandPathPoint(ctx, x, y) {
    let px = x;
    let py = y;
    if (typeof ctx.getTransform === 'function') {
      const m = ctx.getTransform();
      px = m.a * x + m.c * y + m.e;
      py = m.b * x + m.d * y + m.f;
    }
    const b = ctx.__pathBounds;
    if (!b) {
      ctx.__pathBounds = { x1: px, y1: py, x2: px, y2: py };
    } else {
      if (px < b.x1) b.x1 = px;
      if (py < b.y1) b.y1 = py;
      if (px > b.x2) b.x2 = px;
      if (py > b.y2) b.y2 = py;
    }
  }

  proto.save = function () {
    if (isDarkTargeted && isSheetsGridCanvas(this.canvas)) {
      if (!this.__clipStack) this.__clipStack = [];
      this.__clipStack.push(this.__currentClip || null);
    }
    return origSave.apply(this, arguments);
  };

  proto.restore = function () {
    if (this.__clipStack && this.__clipStack.length > 0) {
      this.__currentClip = this.__clipStack.pop();
    }
    return origRestore.apply(this, arguments);
  };

  proto.beginPath = function () {
    this.__pathBounds = null;
    this.__pathIsRect = false;
    return origBeginPath.apply(this, arguments);
  };

  proto.rect = function (x, y, w, h) {
    if (isDarkTargeted && isSheetsGridCanvas(this.canvas)) {
      const box = toDeviceRect(this, x, y, w, h);
      const b = this.__pathBounds;
      if (!b) {
        this.__pathBounds = box;
      } else {
        b.x1 = Math.min(b.x1, box.x1);
        b.y1 = Math.min(b.y1, box.y1);
        b.x2 = Math.max(b.x2, box.x2);
        b.y2 = Math.max(b.y2, box.y2);
      }
      this.__pathIsRect = true;
    }
    return origRect.apply(this, arguments);
  };

  proto.moveTo = function (x, y) {
    if (isDarkTargeted && isSheetsGridCanvas(this.canvas)) {
      expandPathPoint(this, x, y);
    }
    return origMoveTo.apply(this, arguments);
  };

  proto.lineTo = function (x, y) {
    if (isDarkTargeted && isSheetsGridCanvas(this.canvas)) {
      expandPathPoint(this, x, y);
    }
    return origLineTo.apply(this, arguments);
  };

  proto.clip = function () {
    if (isDarkTargeted && isSheetsGridCanvas(this.canvas) && this.__pathBounds) {
      this.__currentClip = clampToClip(this, this.__pathBounds) || {
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
      };
    }
    return origClip.apply(this, arguments);
  };

  proto.clearRect = function (x, y, w, h) {
    if (isDarkTargeted && isSheetsGridCanvas(this.canvas)) {
      const devBox = toDeviceRect(this, x, y, w, h);
      recordCellFill(this, devBox, false);
    }
    return origClearRect.apply(this, arguments);
  };

  function isSourceOver(ctx) {
    return !ctx.globalCompositeOperation || ctx.globalCompositeOperation === 'source-over';
  }

  proto.fillRect = function (x, y, w, h) {
    if (isDarkTargeted && isSourceOver(this) && isSheetsGridCanvas(this.canvas)) {
      const c = parseColor(this.fillStyle);
      const devBox = toDeviceRect(this, x, y, w, h);
      const replacement = resolveAreaFill(this, devBox, c);
      if (replacement) {
        const prev = this.fillStyle;
        this.fillStyle = replacement;
        try {
          return origFillRect.call(this, x, y, w, h);
        } finally {
          this.fillStyle = prev;
        }
      }
    }
    return origFillRect.apply(this, arguments);
  };

  proto.fill = function (...args) {
    if (
      isDarkTargeted &&
      isSourceOver(this) &&
      isSheetsGridCanvas(this.canvas) &&
      (args.length === 0 || typeof args[0] === 'string') &&
      this.__pathBounds
    ) {
      const c = parseColor(this.fillStyle);
      const b = this.__pathBounds;
      const pw = b.x2 - b.x1;
      const ph = b.y2 - b.y1;

      // Small non-rect vector glyph (e.g. header dropdown triangle ▾)
      if (!this.__pathIsRect && pw <= 14 && ph <= 14) {
        const cx = (b.x1 + b.x2) * 0.5;
        const cy = (b.y1 + b.y2) * 0.5;
        const rects = getRectStore(this);
        let onPreserved = false;
        if (rects) {
          for (let i = rects.length - 1; i >= 0; i--) {
            const r = rects[i];
            if (cx >= r.x1 && cx <= r.x2 && cy >= r.y1 && cy <= r.y2) {
              onPreserved = r.preserved;
              break;
            }
          }
        }
        if (!onPreserved) {
          const replacement = mapDarkCellTextColor(c);
          if (replacement) {
            const prev = this.fillStyle;
            this.fillStyle = replacement;
            try {
              return origFill.apply(this, args);
            } finally {
              this.fillStyle = prev;
            }
          }
        }
        return origFill.apply(this, args);
      }

      const replacement = resolveAreaFill(this, b, c);
      if (replacement) {
        const prev = this.fillStyle;
        this.fillStyle = replacement;
        try {
          return origFill.apply(this, args);
        } finally {
          this.fillStyle = prev;
        }
      }
    }
    return origFill.apply(this, arguments);
  };

  proto.strokeRect = function (x, y, w, h) {
    if (isDarkTargeted && isSourceOver(this) && isSheetsGridCanvas(this.canvas)) {
      const replacement = mapNeutralLineColor(parseColor(this.strokeStyle));
      if (replacement) {
        const prev = this.strokeStyle;
        this.strokeStyle = replacement;
        try {
          return origStrokeRect.call(this, x, y, w, h);
        } finally {
          this.strokeStyle = prev;
        }
      }
    }
    return origStrokeRect.apply(this, arguments);
  };

  proto.stroke = function () {
    if (isDarkTargeted && isSourceOver(this) && isSheetsGridCanvas(this.canvas)) {
      const replacement = mapNeutralLineColor(parseColor(this.strokeStyle));
      if (replacement) {
        const prev = this.strokeStyle;
        this.strokeStyle = replacement;
        try {
          return origStroke.apply(this, arguments);
        } finally {
          this.strokeStyle = prev;
        }
      }
    }
    return origStroke.apply(this, arguments);
  };

  proto.fillText = function (text, x, y, ...rest) {
    if (isDarkTargeted && isSourceOver(this) && isSheetsGridCanvas(this.canvas)) {
      if (!isOnPreservedCell(this, x, y)) {
        const replacement = mapDarkCellTextColor(parseColor(this.fillStyle));
        if (replacement) {
          const prev = this.fillStyle;
          this.fillStyle = replacement;
          try {
            return origFillText.call(this, text, x, y, ...rest);
          } finally {
            this.fillStyle = prev;
          }
        }
      }
    }
    return origFillText.apply(this, arguments);
  };

  proto.strokeText = function (text, x, y, ...rest) {
    if (isDarkTargeted && isSourceOver(this) && isSheetsGridCanvas(this.canvas)) {
      if (!isOnPreservedCell(this, x, y)) {
        const replacement = mapDarkCellTextColor(parseColor(this.strokeStyle));
        if (replacement) {
          const prev = this.strokeStyle;
          this.strokeStyle = replacement;
          try {
            return origStrokeText.call(this, text, x, y, ...rest);
          } finally {
            this.strokeStyle = prev;
          }
        }
      }
    }
    return origStrokeText.apply(this, arguments);
  };

  proto.drawImage = function (source, ...args) {
    if (isDarkTargeted) {
      // Google Docs: canvas is inverted by CSS on <html>, so pre-invert user images
      if (isDocsCanvas(this.canvas) && isUserMedia(source)) {
        const prevFilter = this.filter;
        this.filter = prevFilter && prevFilter !== 'none'
          ? `${prevFilter} ${INVERT_FILTER}`
          : INVERT_FILTER;
        try {
          return origDrawImage.call(this, source, ...args);
        } finally {
          this.filter = prevFilter;
        }
      }

      // Google Sheets: #waffle-grid-container is unfiltered in CSS so user images
      // keep 100% original colors naturally; invert only internal monochrome UI sprites
      // drawn onto darkened grid headers/cells.
      if (isSheetsGridCanvas(this.canvas) && isGoogleSprite(source)) {
        const dx = typeof args[4] === 'number' ? args[4] : args[0];
        const dy = typeof args[5] === 'number' ? args[5] : args[1];
        if (typeof dx === 'number' && typeof dy === 'number' && !isOnPreservedCell(this, dx + 4, dy + 8)) {
          const prevFilter = this.filter;
          this.filter = prevFilter && prevFilter !== 'none'
            ? `${prevFilter} ${INVERT_FILTER}`
            : INVERT_FILTER;
          try {
            return origDrawImage.call(this, source, ...args);
          } finally {
            this.filter = prevFilter;
          }
        }
      }
    }

    return origDrawImage.apply(this, arguments);
  };
})();
