/* Kannambathkara Juma Masjid — inauguration poster maker
   Client-side only: pick a photo, drag/pinch to crop, type a name, download the JPEG,
   and share the page with the campaign message. Nothing is uploaded. */
(() => {
  "use strict";

  const I18N = window.KJM_I18N || { ml: {}, en: {} };
  const MAX_PHOTO_BYTES = 30 * 1024 * 1024;
  const MAX_PHOTO_SIDE = 2600;
  const ZOOM_MIN = 1;
  const ZOOM_MAX = 3;
  const ZOOM_STEP = 0.15;
  const LANG_KEY = "kjm.lang";
  const WHATSAPP_BASE = "https://api.whatsapp.com/send?text=";
  const DEFAULT_DOWNLOAD_NAME = "kannambathkara-juma-masjid-poster";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const els = {
    html: document.documentElement,
    brandLink: $("#brandLink"),
    homeScreen: $("#homeScreen"),
    editorScreen: $("#editorScreen"),
    homePoster: $("#homePoster"),
    homeFrame: $("#homeFrame"),
    uploadCta: $("#uploadCta"),
    uploadHint: $("#uploadHint"),
    editorPoster: $("#editorPoster"),
    previewCol: $(".preview-col"),
    canvas: $("#editorCanvas"),
    editorTitle: $("#editorTitle"),
    changePhotoLabel: $("#changePhotoLabel"),
    zoomRange: $("#zoomRange"),
    zoomOutBtn: $("#zoomOutBtn"),
    zoomInBtn: $("#zoomInBtn"),
    zoomOutput: $("#zoomOutput"),
    nameInput: $("#nameInput"),
    nameHint: $("#nameHint"),
    downloadBtn: $("#downloadBtn"),
    downloadLabel: $("#downloadLabel"),
    sharePosterBtn: $("#sharePosterBtn"),
    sharePosterLabel: $("#sharePosterLabel"),
    saveNote: $("#saveNote"),
    shareSiteBtns: $$(".js-share-site"),
    shareWaBtns: $$(".js-share-wa"),
    langButtons: $$(".lang-option"),
    fileInput: $("#fileInput"),
    toast: $("#toast"),
    metaDescription: $('meta[name="description"]'),
    ogTitle: $('meta[property="og:title"]'),
    ogDescription: $('meta[property="og:description"]'),
  };

  const state = {
    lang: "ml",
    screen: "home",
    ready: false,
    frameFailed: false,
    initPromise: null,

    config: null,
    frame: null,
    frameW: 1122,
    frameH: 1402,
    photoRect: { x: 32, y: 148, w: 1058, h: 1002 },
    nameBox: { x: 288, y: 174, w: 544, h: 50, maxFontSize: 44, minFontSize: 16, color: "#0b3a2b" },
    shareCaption: "",
    shareTitle: "",
    downloadName: DEFAULT_DOWNLOAD_NAME,

    photo: null,
    photoW: 0,
    photoH: 0,
    baseScale: 1,
    zoom: 1,
    panX: 0,
    panY: 0,
    name: "",

    photoLoading: false,
    exporting: false,
    rafId: 0,
  };

  /* ------------------------------------------------------------------------
     Language
     ------------------------------------------------------------------------ */

  function t(key, vars) {
    const table = I18N[state.lang] || I18N.ml || {};
    const fallback = I18N.ml || {};
    let text = table[key] !== undefined ? table[key] : fallback[key] !== undefined ? fallback[key] : key;
    if (vars) {
      Object.keys(vars).forEach((name) => {
        text = text.replace(new RegExp(`\\{${name}\\}`, "g"), String(vars[name]));
      });
    }
    return text;
  }

  function detectInitialLanguage() {
    try {
      const fromQuery = new URLSearchParams(window.location.search).get("lang");
      if (fromQuery === "en" || fromQuery === "ml") return fromQuery;
      const stored = window.localStorage.getItem(LANG_KEY);
      if (stored === "en" || stored === "ml") return stored;
    } catch (_) {
      /* storage / URLSearchParams can be unavailable in some private modes */
    }
    return "ml";
  }

  function setLanguage(lang) {
    const next = lang === "en" ? "en" : "ml";
    if (next === state.lang) return;
    state.lang = next;
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch (_) {
      /* ignore */
    }
    clearToast();
    applyTranslations();
  }

  function applyTranslations() {
    els.html.lang = state.lang;

    $$("[data-i18n]").forEach((el) => {
      el.textContent = t(el.dataset.i18n);
    });
    $$("[data-i18n-aria-label]").forEach((el) => {
      el.setAttribute("aria-label", t(el.dataset.i18nAriaLabel));
    });
    $$("[data-i18n-title]").forEach((el) => {
      el.setAttribute("title", t(el.dataset.i18nTitle));
    });
    $$("[data-i18n-placeholder]").forEach((el) => {
      el.setAttribute("placeholder", t(el.dataset.i18nPlaceholder));
    });
    $$("[data-i18n-alt]").forEach((el) => {
      el.setAttribute("alt", t(el.dataset.i18nAlt));
    });

    els.langButtons.forEach((button) => {
      const active = button.dataset.lang === state.lang;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    const title = t("pageTitle");
    const description = t("metaDescription");
    document.title = title;
    if (els.metaDescription) els.metaDescription.setAttribute("content", description);
    if (els.ogTitle) els.ogTitle.setAttribute("content", title);
    if (els.ogDescription) els.ogDescription.setAttribute("content", description);

    els.saveNote.textContent = t("saveNote", { w: state.frameW, h: state.frameH });
    refreshUploadHint();
    updateShareLinks();
  }

  function refreshUploadHint() {
    if (!els.uploadHint) return;
    els.uploadHint.textContent = state.photoLoading ? t("openingPhoto") : t("uploadHint");
  }

  /* ------------------------------------------------------------------------
     Toast + utilities
     ------------------------------------------------------------------------ */

  let toastTimer = 0;
  function toast(message, isError = false, duration = 3600) {
    window.clearTimeout(toastTimer);
    els.toast.textContent = message;
    els.toast.classList.toggle("is-error", Boolean(isError));
    els.toast.classList.add("is-visible");
    toastTimer = window.setTimeout(() => {
      els.toast.classList.remove("is-visible");
    }, duration);
  }

  function clearToast() {
    window.clearTimeout(toastTimer);
    els.toast.classList.remove("is-visible");
  }

  function getSiteUrl() {
    try {
      const url = new URL(window.location.href);
      url.hash = "";
      url.search = "";
      url.pathname = url.pathname.replace(/\/index\.html?$/i, "/");
      return url.toString();
    } catch (_) {
      return window.location.href.split(/[?#]/)[0];
    }
  }

  function getVisitorId() {
    try {
      let id = window.localStorage.getItem("kjm.visitor");
      if (!id) {
        id = (window.crypto && typeof window.crypto.randomUUID === "function")
          ? window.crypto.randomUUID()
          : `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        window.localStorage.setItem("kjm.visitor", id);
      }
      return id;
    } catch (_) {
      return "";
    }
  }

  // Optional: when analytics-config.js contains a Google Apps Script Web App URL,
  // log completed poster actions (name + action + timestamp) to a Google Sheet.
  // No photo, caption, or browsing data is sent; with the URL empty this is a no-op.
  function logUsage(action) {
    const endpoint = typeof window.KJM_USAGE_LOG_URL === "string" ? window.KJM_USAGE_LOG_URL.trim() : "";
    const name = state.name.trim();
    if (!endpoint || !name) return;

    try {
      const body = JSON.stringify({
        name,
        action,
        visitor: getVisitorId(),
        page: getSiteUrl(),
        at: new Date().toISOString(),
      });
      fetch(endpoint, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body,
        keepalive: true,
      }).catch(() => {});
    } catch (_) {
      /* never block sharing/downloading because logging failed */
    }
  }

  function shareMessage() {
    const caption = typeof state.shareCaption === "string" ? state.shareCaption.trim() : "";
    const url = getSiteUrl();
    return caption ? `${caption}\n\n${url}` : url;
  }

  function updateShareLinks() {
    const href = `${WHATSAPP_BASE}${encodeURIComponent(shareMessage())}`;
    els.shareWaBtns.forEach((link) => {
      link.href = href;
    });
  }

  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {
      /* try the legacy route below */
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-1000px";
      area.style.left = "-1000px";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.focus({ preventScroll: true });
      area.select();
      area.setSelectionRange(0, area.value.length);
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    } catch (_) {
      return false;
    }
  }

  async function shareSite() {
    updateShareLinks();
    const text = shareMessage();
    const title = t("shareTitle");

    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title, text });
        return;
      } catch (error) {
        if (error && error.name === "AbortError") return;
        console.warn("Native share unavailable, copying instead", error);
      }
    }

    const copied = await copyText(text);
    toast(copied ? t("toastCopied") : t("toastCopyFail"), !copied, 4600);
  }

  /* ------------------------------------------------------------------------
     Image decoding
     ------------------------------------------------------------------------ */

  async function decodeImage(blob) {
    if (typeof createImageBitmap === "function") {
      try {
        return await createImageBitmap(blob, { imageOrientation: "from-image" });
      } catch (_) {
        /* try the next route */
      }
      try {
        return await createImageBitmap(blob);
      } catch (_) {
        /* fall through to <img> */
      }
    }

    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("decode-failed"));
      };
      img.src = url;
    });
  }

  async function decodePhoto(file) {
    let image = await decodeImage(file);
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error("empty-image");

    if (Math.max(width, height) > MAX_PHOTO_SIDE) {
      const scale = MAX_PHOTO_SIDE / Math.max(width, height);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      if (typeof image.close === "function") image.close();
      image = canvas;
    }
    return image;
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => {
      const fallback = () => {
        try {
          resolve(dataUrlToBlob(canvas.toDataURL(type, quality)));
        } catch (_) {
          resolve(null);
        }
      };
      if (typeof canvas.toBlob === "function") {
        try {
          canvas.toBlob((blob) => resolve(blob || null), type, quality);
        } catch (_) {
          fallback();
        }
      } else {
        fallback();
      }
    });
  }

  function dataUrlToBlob(dataUrl) {
    const [head, body] = dataUrl.split(",");
    const mimeMatch = /:(.*?);/.exec(head || "");
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const binary = atob(body || "");
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  /* ------------------------------------------------------------------------
     Config + frame loading
     ------------------------------------------------------------------------ */

  function normalizeConfig(raw) {
    if (!raw || typeof raw !== "object") throw new Error("bad-config");

    const frame = raw.frame;
    if (!frame || typeof frame !== "object") throw new Error("bad-config");
    const frameW = Math.round(Number(frame.width));
    const frameH = Math.round(Number(frame.height));
    if (
      !Number.isFinite(frameW) || !Number.isFinite(frameH) ||
      frameW < 100 || frameH < 100 || frameW > 6000 || frameH > 6000
    ) {
      throw new Error("bad-frame-size");
    }
    if (typeof frame.src !== "string" || !frame.src.trim()) throw new Error("bad-frame-src");

    const r = raw.photoRect;
    if (!r || typeof r !== "object") throw new Error("bad-rect");
    const rx = Number(r.x), ry = Number(r.y), rw = Number(r.width), rh = Number(r.height);
    if (![rx, ry, rw, rh].every(Number.isFinite) || rw <= 0 || rh <= 0) throw new Error("bad-rect");
    const x = clamp(Math.round(rx), 0, frameW - 1);
    const y = clamp(Math.round(ry), 0, frameH - 1);
    const width = clamp(Math.round(rw), 1, frameW - x);
    const height = clamp(Math.round(rh), 1, frameH - y);

    const n = raw.nameBox && typeof raw.nameBox === "object" ? raw.nameBox : {};
    const nx = Number.isFinite(Number(n.x)) ? Number(n.x) : Math.round(frameW * 0.257);
    const ny = Number.isFinite(Number(n.y)) ? Number(n.y) : Math.round(frameH * 0.124);
    const nw = Number.isFinite(Number(n.width)) ? Number(n.width) : Math.round(frameW * 0.485);
    const nh = Number.isFinite(Number(n.height)) ? Number(n.height) : Math.round(frameH * 0.036);
    const nameBox = {
      x: clamp(nx, 0, frameW - 1),
      y: clamp(ny, 0, frameH - 1),
      w: clamp(nw, 8, frameW),
      h: clamp(nh, 8, frameH),
      maxFontSize: clamp(Number(n.maxFontSize) || 44, 8, 200),
      minFontSize: clamp(Number(n.minFontSize) || 16, 6, 200),
      color: typeof n.color === "string" && n.color.trim() ? n.color.trim() : "#0b3a2b",
    };
    if (nameBox.x + nameBox.w > frameW) nameBox.w = frameW - nameBox.x;
    if (nameBox.y + nameBox.h > frameH) nameBox.h = frameH - nameBox.y;

    const shareCaption =
      typeof raw.shareCaption === "string" ? raw.shareCaption :
      typeof raw.caption === "string" ? raw.caption : "";

    return {
      version: Number.isFinite(Number(raw.version)) ? Number(raw.version) : 1,
      frame: {
        src: frame.src.trim(),
        fallbackSrc: typeof frame.fallbackSrc === "string" ? frame.fallbackSrc.trim() : "",
        width: frameW,
        height: frameH,
        updatedAt: typeof frame.updatedAt === "string" ? frame.updatedAt : "",
      },
      photoRect: { x, y, w: width, h: height },
      nameBox,
      shareCaption,
      shareTitle: typeof raw.shareTitle === "string" && raw.shareTitle.trim() ? raw.shareTitle.trim() : "",
      downloadName:
        typeof raw.downloadName === "string" && raw.downloadName.trim()
          ? raw.downloadName.trim()
          : DEFAULT_DOWNLOAD_NAME,
    };
  }

  async function fetchConfig() {
    const res = await fetch(`config.json?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`config-http-${res.status}`);
    return normalizeConfig(await res.json());
  }

  function withVersion(src, updatedAt) {
    try {
      const url = new URL(src, window.location.href);
      if (url.origin !== window.location.origin) return null;
      if (updatedAt) url.searchParams.set("v", updatedAt);
      return url.href;
    } catch (_) {
      return null;
    }
  }

  function setHomeFrameSource(config) {
    const primary = withVersion(config.frame.src, config.frame.updatedAt);
    const fallback = config.frame.fallbackSrc
      ? withVersion(config.frame.fallbackSrc, config.frame.updatedAt)
      : null;
    if (!primary) return;
    let triedFallback = false;
    els.homeFrame.onerror = () => {
      if (!triedFallback && fallback && fallback !== primary) {
        triedFallback = true;
        els.homeFrame.src = fallback;
      }
    };
    els.homeFrame.src = primary;
  }

  async function loadFrame(config) {
    const sources = [];
    [config.frame.src, config.frame.fallbackSrc].forEach((src) => {
      if (src && !sources.includes(src)) sources.push(src);
    });

    let lastError = null;
    for (const src of sources) {
      try {
        const href = withVersion(src, config.frame.updatedAt);
        if (!href) throw new Error("frame-must-be-same-origin");
        const res = await fetch(href, { cache: "no-store" });
        if (!res.ok) throw new Error(`frame-http-${res.status}`);
        const blob = await res.blob();
        return await decodeImage(blob);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("frame-load-failed");
  }

  async function boot() {
    try {
      const config = await fetchConfig();
      const frame = await loadFrame(config);

      state.config = config;
      state.frame = frame;
      state.frameW = config.frame.width;
      state.frameH = config.frame.height;
      state.photoRect = config.photoRect;
      state.nameBox = config.nameBox;
      state.shareCaption = config.shareCaption;
      state.shareTitle = config.shareTitle;
      state.downloadName = config.downloadName;
      state.ready = true;

      setHomeFrameSource(config);
      applyTranslations();
      drawPreview();
    } catch (error) {
      console.warn("Kannambathkara frame failed to load", error);
      state.ready = false;
      state.frameFailed = true;
      toast(t("toastFrame"), true, 5000);
    }
  }

  /* ------------------------------------------------------------------------
     Screen state
     ------------------------------------------------------------------------ */

  function hasValidName() {
    return state.name.trim().length > 0;
  }

  function updateActionAvailability() {
    const hasName = hasValidName();
    const blocked = !state.photo || !state.frame || !hasName || state.exporting || state.photoLoading;
    els.downloadBtn.disabled = blocked;
    els.sharePosterBtn.disabled = blocked;
    els.nameHint.hidden = hasName;
  }

  function resetToHome() {
    if (state.photo && typeof state.photo.close === "function") state.photo.close();
    state.photo = null;
    state.photoW = 0;
    state.photoH = 0;
    state.baseScale = 1;
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    state.name = "";
    els.nameInput.value = "";
    state.screen = "home";
    updateActionAvailability();

    els.editorScreen.hidden = true;
    els.homeScreen.hidden = false;
    els.homePoster.classList.remove("is-dragover");
    window.scrollTo(0, 0);
    window.requestAnimationFrame(() => els.uploadCta.focus({ preventScroll: true }));
  }

  function showEditor() {
    state.screen = "editor";
    els.homeScreen.hidden = true;
    els.editorScreen.hidden = false;
    updateActionAvailability();
    window.scrollTo(0, 0);
    drawPreview();
    window.requestAnimationFrame(() => {
      drawPreview();
      els.editorTitle.focus({ preventScroll: true });
    });
  }

  /* ------------------------------------------------------------------------
     Photo placement maths
     ------------------------------------------------------------------------ */

  function computeBaseScale() {
    if (!state.photo) return 1;
    return Math.max(state.photoRect.w / state.photoW, state.photoRect.h / state.photoH);
  }

  function resetTransform() {
    state.baseScale = computeBaseScale();
    state.zoom = ZOOM_MIN;
    state.panX = 0;
    state.panY = 0;
    updateZoomUI();
  }

  function clampPan() {
    if (!state.photo) return;
    const drawnW = state.photoW * state.baseScale * state.zoom;
    const drawnH = state.photoH * state.baseScale * state.zoom;
    const maxX = Math.max(0, (drawnW - state.photoRect.w) / 2);
    const maxY = Math.max(0, (drawnH - state.photoRect.h) / 2);
    state.panX = clamp(state.panX, -maxX, maxX);
    state.panY = clamp(state.panY, -maxY, maxY);
  }

  function updateZoomUI() {
    const percent = Math.round(state.zoom * 100);
    els.zoomRange.value = String(state.zoom);
    els.zoomRange.setAttribute("aria-valuetext", `${percent}%`);
    els.zoomOutput.textContent = `${percent}%`;
    els.zoomOutBtn.disabled = state.zoom <= ZOOM_MIN + 0.001;
    els.zoomInBtn.disabled = state.zoom >= ZOOM_MAX - 0.001;
  }

  function setZoom(nextZoom, focal = null) {
    if (!state.photo) return;
    const oldZoom = state.zoom;
    const newZoom = clamp(nextZoom, ZOOM_MIN, ZOOM_MAX);
    if (Math.abs(newZoom - oldZoom) < 0.0001) {
      updateZoomUI();
      return;
    }

    const rect = state.photoRect;
    const focus = focal || { x: 0, y: 0 };
    const dw0 = state.photoW * state.baseScale * oldZoom;
    const dh0 = state.photoH * state.baseScale * oldZoom;
    const dw1 = state.photoW * state.baseScale * newZoom;
    const dh1 = state.photoH * state.baseScale * newZoom;

    // Image top-left offset from the window centre.
    const offX0 = state.panX - (dw0 - rect.w) / 2;
    const offY0 = state.panY - (dh0 - rect.h) / 2;
    const ratio = newZoom / oldZoom;
    const offX1 = focus.x - (focus.x - offX0) * ratio;
    const offY1 = focus.y - (focus.y - offY0) * ratio;

    state.zoom = newZoom;
    state.panX = offX1 + (dw1 - rect.w) / 2;
    state.panY = offY1 + (dh1 - rect.h) / 2;
    clampPan();
    updateZoomUI();
    requestDraw();
  }

  function focalFromClient(clientX, clientY) {
    const bounds = els.canvas.getBoundingClientRect();
    const scale = state.frameW / bounds.width;
    const cx = state.photoRect.x + state.photoRect.w / 2;
    const cy = state.photoRect.y + state.photoRect.h / 2;
    return {
      x: (clientX - bounds.left) * scale - cx,
      y: (clientY - bounds.top) * scale - cy,
    };
  }

  /* ------------------------------------------------------------------------
     Pointer / touch interaction on the poster preview
     ------------------------------------------------------------------------ */

  const pointers = new Map();
  let panStart = null;
  let pinchStart = null;

  function startPan(pointer) {
    panStart = {
      id: pointer.id,
      x: pointer.x,
      y: pointer.y,
      panX: state.panX,
      panY: state.panY,
    };
  }

  function startPinch() {
    const pts = Array.from(pointers.values());
    if (pts.length < 2) return;
    const a = pts[0];
    const b = pts[1];
    pinchStart = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      zoom: state.zoom,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
    panStart = null;
  }

  function onPointerDown(event) {
    if (!state.photo || state.photoLoading || state.exporting) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    try {
      els.canvas.setPointerCapture(event.pointerId);
    } catch (_) {
      /* ignore */
    }
    pointers.set(event.pointerId, { id: event.pointerId, x: event.clientX, y: event.clientY });

    if (pointers.size === 1) {
      startPan(Array.from(pointers.values())[0]);
    } else if (pointers.size === 2) {
      startPinch();
    }
    els.editorPoster.classList.add("is-dragging");
    event.preventDefault();
  }

  function onPointerMove(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { id: event.pointerId, x: event.clientX, y: event.clientY });

    if (pinchStart && pointers.size >= 2) {
      const pts = Array.from(pointers.values());
      const a = pts[0];
      const b = pts[1];
      const distance = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const focal = focalFromClient(pinchStart.midX, pinchStart.midY);
      setZoom(pinchStart.zoom * (distance / pinchStart.dist), focal);
      event.preventDefault();
      return;
    }

    if (panStart && panStart.id === event.pointerId) {
      const bounds = els.canvas.getBoundingClientRect();
      const scale = state.frameW / bounds.width;
      state.panX = panStart.panX + (event.clientX - panStart.x) * scale;
      state.panY = panStart.panY + (event.clientY - panStart.y) * scale;
      clampPan();
      requestDraw();
      event.preventDefault();
    }
  }

  function endPointer(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    try {
      if (els.canvas.hasPointerCapture(event.pointerId)) {
        els.canvas.releasePointerCapture(event.pointerId);
      }
    } catch (_) {
      /* ignore */
    }

    if (pointers.size === 0) {
      panStart = null;
      pinchStart = null;
      els.editorPoster.classList.remove("is-dragging");
    } else if (pointers.size === 1) {
      pinchStart = null;
      startPan(Array.from(pointers.values())[0]);
    } else {
      startPinch();
    }
  }

  function onWheel(event) {
    if (!state.photo || state.exporting || state.screen !== "editor") return;
    event.preventDefault();
    const focal = focalFromClient(event.clientX, event.clientY);
    const factor = Math.exp(-event.deltaY * 0.0015);
    setZoom(state.zoom * factor, focal);
  }

  function onCanvasKeyDown(event) {
    if (!state.photo || state.exporting) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const step = 16;
    let handled = true;
    switch (event.key) {
      case "ArrowLeft": state.panX -= step; break;
      case "ArrowRight": state.panX += step; break;
      case "ArrowUp": state.panY -= step; break;
      case "ArrowDown": state.panY += step; break;
      case "+":
      case "=": setZoom(state.zoom + ZOOM_STEP); break;
      case "-":
      case "_": setZoom(state.zoom - ZOOM_STEP); break;
      default: handled = false;
    }
    if (handled) {
      event.preventDefault();
      clampPan();
      requestDraw();
    }
  }

  /* ------------------------------------------------------------------------
     Rendering
     ------------------------------------------------------------------------ */

  function renderScene(ctx, targetW, targetH) {
    const { frameW, frameH, photoRect: r, photo, photoW, photoH, frame } = state;

    ctx.save();
    ctx.setTransform(targetW / frameW, 0, 0, targetH / frameH, 0, 0);
    ctx.clearRect(0, 0, frameW, frameH);

    // Opaque paper beneath everything (also keeps the JPEG free of transparency).
    ctx.fillStyle = "#f4eddb";
    ctx.fillRect(0, 0, frameW, frameH);

    if (photo) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();

      const scale = state.baseScale * state.zoom;
      const drawnW = photoW * scale;
      const drawnH = photoH * scale;
      const dx = r.x + (r.w - drawnW) / 2 + state.panX;
      const dy = r.y + (r.h - drawnH) / 2 + state.panY;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(photo, dx, dy, drawnW, drawnH);
      ctx.restore();
    }

    if (frame) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(frame, 0, 0, frameW, frameH);
    }

    drawName(ctx);
    ctx.restore();
  }

  function drawName(ctx) {
    const text = state.name.trim();
    const box = state.nameBox;
    if (!text || !box) return;

    const maxSize = Math.max(8, box.maxFontSize || 44);
    const minSize = Math.max(6, box.minFontSize || 16);
    const fontFor = (size) => `700 ${size}px "Noto Sans Malayalam", "Manrope", "Avenir Next", sans-serif`;
    const targetWidth = Math.max(1, box.w);

    let size = maxSize;
    ctx.save();
    ctx.font = fontFor(size);
    let textWidth = ctx.measureText(text).width;
    while (textWidth > targetWidth && size > minSize) {
      size -= 1;
      ctx.font = fontFor(size);
      textWidth = ctx.measureText(text).width;
    }

    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2 + 1;
    ctx.fillStyle = box.color || "#0b3a2b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (textWidth > targetWidth) {
      ctx.translate(cx, cy);
      ctx.scale(targetWidth / textWidth, 1);
      ctx.fillText(text, 0, 0);
    } else {
      ctx.fillText(text, cx, cy);
    }
    ctx.restore();
  }

  function resizeCanvasToDisplaySize() {
    const canvas = els.canvas;
    const cssWidth = canvas.clientWidth;
    if (!cssWidth) return false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.min(state.frameW, Math.max(320, Math.round(cssWidth * dpr)));
    const targetH = Math.max(1, Math.round(targetW * (state.frameH / state.frameW)));
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
      return true;
    }
    return false;
  }

  function drawPreview() {
    if (state.rafId) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    if (state.screen !== "editor" || !els.canvas.clientWidth) return;
    resizeCanvasToDisplaySize();
    const ctx = els.canvas.getContext("2d");
    if (ctx) renderScene(ctx, els.canvas.width, els.canvas.height);
  }

  function requestDraw() {
    if (state.rafId) return;
    state.rafId = window.requestAnimationFrame(() => {
      state.rafId = 0;
      drawPreview();
    });
  }

  /* ------------------------------------------------------------------------
     Photo selection
     ------------------------------------------------------------------------ */

  async function handleFile(file) {
    if (!file || state.photoLoading) return;

    if (file.size > MAX_PHOTO_BYTES) {
      toast(t("toastTooBig"), true);
      els.fileInput.value = "";
      return;
    }
    const looksLikeImage =
      (file.type && file.type.startsWith("image/")) ||
      /\.(jpe?g|png|webp|avif|heic|heif|gif|bmp)$/i.test(file.name || "");
    if (!looksLikeImage) {
      toast(t("toastNotImage"), true);
      els.fileInput.value = "";
      return;
    }

    state.photoLoading = true;
    updateActionAvailability();
    els.uploadCta.classList.add("is-busy");
    els.uploadCta.setAttribute("aria-disabled", "true");
    els.changePhotoLabel.classList.add("is-busy");
    refreshUploadHint();

    let nextPhoto = null;
    try {
      nextPhoto = await decodePhoto(file);

      if (!state.ready && state.initPromise) {
        try { await state.initPromise; } catch (_) { /* handled by boot() */ }
      }
      if (!state.ready || !state.frame || !state.config) {
        if (typeof nextPhoto.close === "function") nextPhoto.close();
        nextPhoto = null;
        toast(t("toastFrame"), true, 4600);
        return;
      }

      const width = nextPhoto.naturalWidth || nextPhoto.width;
      const height = nextPhoto.naturalHeight || nextPhoto.height;
      if (!width || !height) throw new Error("empty-photo");

      if (state.photo && typeof state.photo.close === "function") state.photo.close();
      state.photo = nextPhoto;
      nextPhoto = null;
      state.photoW = width;
      state.photoH = height;
      resetTransform();

      showEditor();
      updateZoomUI();
      drawPreview();
    } catch (error) {
      console.warn("Photo could not be opened", error);
      if (nextPhoto && typeof nextPhoto.close === "function") nextPhoto.close();
      toast(t("toastDecode"), true);
    } finally {
      state.photoLoading = false;
      updateActionAvailability();
      els.uploadCta.classList.remove("is-busy");
      els.uploadCta.removeAttribute("aria-disabled");
      els.changePhotoLabel.classList.remove("is-busy");
      refreshUploadHint();
      els.fileInput.value = "";
    }
  }

  function triggerLabelPicker() {
    if (state.photoLoading) return;
    els.fileInput.click();
  }

  /* ------------------------------------------------------------------------
     Download poster
     ------------------------------------------------------------------------ */

  function posterFileName() {
    const raw = state.downloadName || (state.config && state.config.downloadName) || DEFAULT_DOWNLOAD_NAME;
    const base = String(raw)
      .replace(/\.(jpe?g|png)$/i, "")
      .replace(/[^a-zA-Z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return `${base || DEFAULT_DOWNLOAD_NAME}.jpg`;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  async function buildPosterBlob() {
    const canvas = document.createElement("canvas");
    canvas.width = state.frameW;
    canvas.height = state.frameH;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no-canvas-context");
    renderScene(ctx, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, "image/jpeg", 0.92);
    if (!blob) throw new Error("export-failed");
    return blob;
  }

  function canShareFilesNow() {
    if (typeof navigator.share !== "function" || typeof navigator.canShare !== "function" || typeof File === "undefined") {
      return false;
    }
    try {
      const probe = new File([new Blob(["x"], { type: "image/jpeg" })], "probe.jpg", { type: "image/jpeg" });
      return navigator.canShare({ files: [probe] });
    } catch (_) {
      return false;
    }
  }

  function setExportBusy(busy, action = "") {
    state.exporting = busy;
    els.downloadLabel.textContent = busy && action === "download" ? t("preparingPoster") : t("downloadBtn");
    els.sharePosterLabel.textContent = busy && action === "share" ? t("preparingPoster") : t("sharePosterWhatsApp");
    updateActionAvailability();
  }

  async function downloadPoster() {
    if (!state.photo || !state.frame || state.exporting || !hasValidName()) return;

    setExportBusy(true, "download");
    try {
      const blob = await buildPosterBlob();
      triggerDownload(blob, posterFileName());
      logUsage("download");
      toast(t("toastDownloaded"), false, 3000);
    } catch (error) {
      console.warn("Poster export failed", error);
      toast(t("toastExportFail"), true);
    } finally {
      setExportBusy(false);
    }
  }

  // Not async on purpose: the desktop fallback opens its WhatsApp tab inside the
  // click gesture so popup blockers allow the redirect once the JPEG is ready.
  function handleSharePosterClick() {
    if (!state.photo || !state.frame || state.photoLoading || state.exporting || !hasValidName()) return;
    const native = canShareFilesNow();
    let popup = null;
    if (!native) {
      try {
        popup = window.open("", "_blank");
      } catch (_) {
        popup = null;
      }
    }
    runSharePoster({ native, popup });
  }

  async function runSharePoster(job) {
    setExportBusy(true, "share");
    try {
      const blob = await buildPosterBlob();

      if (job.native) {
        const file = new File([blob], posterFileName(), { type: "image/jpeg", lastModified: Date.now() });
        // Poster sharing sends the finished photo only — no caption or extra text.
        const payload = { files: [file] };
        try {
          if (typeof navigator.canShare === "function" && !navigator.canShare(payload)) {
            throw new Error("cannot-share-files");
          }
          await navigator.share(payload);
          logUsage("whatsapp_share");
          toast(t("toastPosterShared"), false, 2600);
          return;
        } catch (error) {
          if (error && error.name === "AbortError") return; // visitor closed the share sheet
          console.warn("Native file share unavailable, using fallback", error);
        }
      }

      // Desktop / unsupported browsers: Web Share cannot attach files to a
      // wa.me link, so download the image and open WhatsApp with no text.
      triggerDownload(blob, posterFileName());
      const href = "https://api.whatsapp.com/send";
      let opened = false;

      if (job.popup && !job.popup.closed) {
        try {
          job.popup.location.href = href;
          opened = true;
          job.popup = null;
        } catch (_) {
          try { job.popup.close(); } catch (_) { /* ignore */ }
          job.popup = null;
        }
      }
      if (!opened) {
        try {
          window.open(href, "_blank", "noopener");
        } catch (_) {
          /* popup blocked — the download still works */
        }
      }

      logUsage("whatsapp_share");
      toast(t("toastPosterFallback"), false, 6000);
    } catch (error) {
      console.warn("Poster share failed", error);
      toast(t("toastExportFail"), true);
    } finally {
      if (job.popup && !job.popup.closed) {
        try { job.popup.close(); } catch (_) { /* ignore */ }
      }
      setExportBusy(false);
    }
  }

  /* ------------------------------------------------------------------------
     Events + init
     ------------------------------------------------------------------------ */

  function bindEvents() {
    els.langButtons.forEach((button) => {
      button.addEventListener("click", () => setLanguage(button.dataset.lang));
    });

    els.shareSiteBtns.forEach((button) => {
      button.addEventListener("click", shareSite);
    });

    els.brandLink.addEventListener("click", (event) => {
      event.preventDefault();
      if (state.screen === "editor") resetToHome();
      else window.scrollTo(0, 0);
    });

    // Labels open the photo picker natively on iOS/Android. The keydown handler
    // gives keyboard users the same behaviour.
    [els.uploadCta, els.changePhotoLabel].forEach((label) => {
      label.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          triggerLabelPicker();
        }
      });
    });

    els.fileInput.addEventListener("change", () => {
      const file = els.fileInput.files && els.fileInput.files[0];
      if (file) handleFile(file);
      else els.fileInput.value = "";
    });

    // Desktop drag & drop onto the empty frame.
    ["dragenter", "dragover"].forEach((type) => {
      els.homePoster.addEventListener(type, (event) => {
        if (state.screen !== "home" || state.photoLoading) return;
        event.preventDefault();
        els.homePoster.classList.add("is-dragover");
      });
    });
    els.homePoster.addEventListener("dragleave", (event) => {
      if (!els.homePoster.contains(event.relatedTarget)) {
        els.homePoster.classList.remove("is-dragover");
      }
    });
    els.homePoster.addEventListener("drop", (event) => {
      event.preventDefault();
      els.homePoster.classList.remove("is-dragover");
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file && state.screen === "home") handleFile(file);
    });

    els.zoomRange.addEventListener("input", () => {
      setZoom(parseFloat(els.zoomRange.value));
    });
    els.zoomOutBtn.addEventListener("click", () => setZoom(state.zoom - ZOOM_STEP));
    els.zoomInBtn.addEventListener("click", () => setZoom(state.zoom + ZOOM_STEP));

    els.nameInput.addEventListener("input", () => {
      state.name = els.nameInput.value;
      updateActionAvailability();
      requestDraw();
    });

    els.canvas.addEventListener("pointerdown", onPointerDown);
    els.canvas.addEventListener("pointermove", onPointerMove);
    els.canvas.addEventListener("pointerup", endPointer);
    els.canvas.addEventListener("pointercancel", endPointer);
    els.canvas.addEventListener("lostpointercapture", endPointer);
    els.canvas.addEventListener("wheel", onWheel, { passive: false });
    els.canvas.addEventListener("keydown", onCanvasKeyDown);

    els.downloadBtn.addEventListener("click", downloadPoster);
    els.sharePosterBtn.addEventListener("click", handleSharePosterClick);

    if (typeof ResizeObserver === "function") {
      const observer = new ResizeObserver(() => {
        if (state.screen === "editor") drawPreview();
      });
      observer.observe(els.previewCol || els.editorPoster);
    }
    window.addEventListener("resize", () => {
      if (state.screen === "editor") drawPreview();
    });
    window.addEventListener("orientationchange", () => {
      if (state.screen === "editor") window.setTimeout(drawPreview, 120);
    });

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (state.screen === "editor") requestDraw();
      }).catch(() => {});
    }
  }

  function init() {
    state.lang = detectInitialLanguage();
    applyTranslations();
    bindEvents();
    updateActionAvailability();
    state.initPromise = boot();
  }

  init();
})();
