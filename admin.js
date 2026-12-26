/* Kannambathkara Juma Masjid — admin frame editor
   Edit locally first (frame, photo window, name banner, share message, file name).
   GitHub credentials are requested only when publishing; the fine-grained token
   stays in this browser and commits assets/frame.* + config.json to the repo. */
(() => {
  "use strict";

  const STORAGE_KEY = "framePalli.admin.v1";
  const API_ROOT = "https://api.github.com";
  const MIN_RECT = 64;
  const MIN_NAME_W = 40;
  const MIN_NAME_H = 16;
  const MAX_FRAME_BYTES = 8 * 1024 * 1024;
  const MAX_FRAME_SIDE = 3000;
  const MIN_FRAME_SIDE = 300;
  const DEFAULT_DOWNLOAD_NAME = "kannambathkara-juma-masjid-poster";

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const els = {
    draftMessage: $("#draftMessage"),
    editor: $("#editor"),

    frameStage: $("#frameStage"),
    framePreview: $("#framePreview"),
    frameDimsChip: $("#frameDimsChip"),
    studioHelp: $("#studioHelp"),
    editTabs: $$(".edit-tab"),
    photoCard: $("#photoCard"),
    nameCard: $("#nameCard"),
    cropBox: $("#cropBox"),
    cropSizeLabel: $("#cropSizeLabel"),
    nameBoxPreview: $("#nameBoxPreview"),
    nameBoxSample: $("#nameBoxSample"),
    uploadFrameBtn: $("#uploadFrameBtn"),
    frameFileInput: $("#frameFileInput"),
    frameMessage: $("#frameMessage"),
    transparencyWarning: $("#transparencyWarning"),

    rectX: $("#rectX"),
    rectY: $("#rectY"),
    rectW: $("#rectW"),
    rectH: $("#rectH"),

    nameX: $("#nameX"),
    nameY: $("#nameY"),
    nameW: $("#nameW"),
    nameH: $("#nameH"),

    shareCaptionInput: $("#shareCaptionInput"),
    shareCaptionCount: $("#shareCaptionCount"),
    downloadNameInput: $("#downloadNameInput"),

    dirtyDot: $("#dirtyDot"),
    dirtyLabel: $("#dirtyLabel"),
    resetBtn: $("#resetBtn"),
    saveBtn: $("#saveBtn"),
    saveMessage: $("#saveMessage"),

    connectDialog: $("#connectDialog"),
    connectForm: $("#connectForm"),
    connectCloseBtn: $("#connectCloseBtn"),
    connOwner: $("#connOwner"),
    connRepo: $("#connRepo"),
    connBranch: $("#connBranch"),
    connToken: $("#connToken"),
    connForgetBtn: $("#connectForgetBtn"),
    connCancelBtn: $("#connectCancelBtn"),
    connSubmitBtn: $("#connectSubmitBtn"),
    connectMessage: $("#connectMessage"),
    connectRepoHint: $("#connectRepoHint"),

    toast: $("#toast"),
  };

  const rectInputs = [els.rectX, els.rectY, els.rectW, els.rectH];
  const nameInputs = [els.nameX, els.nameY, els.nameW, els.nameH];
  const editableControls = [
    els.rectX, els.rectY, els.rectW, els.rectH,
    els.nameX, els.nameY, els.nameW, els.nameH,
    els.shareCaptionInput,
    els.downloadNameInput,
    els.uploadFrameBtn,
  ];

  const state = {
    loaded: false,
    busy: false,
    publishing: false,
    editView: "photo",

    config: null,
    configSha: null,
    configShaKey: "",
    frameW: 0,
    frameH: 0,
    rect: { x: 0, y: 0, w: 0, h: 0 },
    nameBox: { x: 0, y: 0, w: 0, h: 0, maxFontSize: 44, minFontSize: 16, color: "#0b3a2b" },
    shareCaption: "",
    downloadName: DEFAULT_DOWNLOAD_NAME,

    // frame = { src, fallbackSrc, ext, previewUrl, blob, isNew, fileName, updatedAt }
    frame: null,
    frameSample: null,
    base: null,
    baseline: "",

    conn: null,
  };

  /* ------------------------------------------------------------------------
     Toasts + small helpers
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

  function setFormMessage(el, text, type = "", links = []) {
    if (!text) {
      el.hidden = true;
      el.textContent = "";
      el.className = "form-message";
      return;
    }
    el.hidden = false;
    el.className = `form-message${type ? ` is-${type}` : ""}`;
    el.textContent = text;
    links.forEach(({ label, href }) => {
      el.append(" ");
      const link = document.createElement("a");
      link.href = href;
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = label;
      el.append(link);
    });
  }

  function setSaveMessage(text, type = "", links = []) {
    setFormMessage(els.saveMessage, text, type, links);
  }
  function clearSaveMessage() {
    setFormMessage(els.saveMessage, "");
  }

  function setConnectMessage(text, type = "", links = []) {
    setFormMessage(els.connectMessage, text, type, links);
  }
  function clearConnectMessage() {
    setFormMessage(els.connectMessage, "");
  }

  function setDraftMessage(text, type = "") {
    setFormMessage(els.draftMessage, text, type);
  }
  function clearDraftMessage() {
    setFormMessage(els.draftMessage, "");
  }

  function setFrameMessage(text, type = "") {
    if (!text) {
      els.frameMessage.hidden = true;
      els.frameMessage.textContent = "";
      els.frameMessage.className = "notice";
      return;
    }
    els.frameMessage.hidden = false;
    els.frameMessage.className = `notice${type ? ` is-${type}` : ""}`;
    els.frameMessage.textContent = text;
  }
  function clearFrameMessage() {
    setFrameMessage("");
  }

  /* ------------------------------------------------------------------------
     Encoding helpers
     ------------------------------------------------------------------------ */

  function utf8ToBase64(text) {
    return bytesToBase64(new TextEncoder().encode(text));
  }

  function bytesToBase64(bytes) {
    const chunk = 0x8000;
    let binary = "";
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  async function blobToBase64(blob) {
    return bytesToBase64(new Uint8Array(await blob.arrayBuffer()));
  }

  /* ------------------------------------------------------------------------
     Config shape (mirrors app.js)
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
    const nbX = clamp(Math.round(nx), 0, frameW - 1);
    const nbY = clamp(Math.round(ny), 0, frameH - 1);
    const nbW = clamp(Math.round(nw), 8, frameW - nbX);
    const nbH = clamp(Math.round(nh), 8, frameH - nbY);

    const shareCaption =
      typeof raw.shareCaption === "string" ? raw.shareCaption :
      typeof raw.caption === "string" ? raw.caption : "";

    return {
      version: Number.isFinite(Number(raw.version)) ? Number(raw.version) : 2,
      frame: {
        src: frame.src.trim(),
        fallbackSrc: typeof frame.fallbackSrc === "string" ? frame.fallbackSrc.trim() : "",
        width: frameW,
        height: frameH,
        updatedAt: typeof frame.updatedAt === "string" ? frame.updatedAt : "",
      },
      photoRect: { x, y, width, height },
      nameBox: {
        x: nbX,
        y: nbY,
        width: nbW,
        height: nbH,
        maxFontSize: clamp(Number(n.maxFontSize) || 44, 8, 200),
        minFontSize: clamp(Number(n.minFontSize) || 16, 6, 200),
        color: typeof n.color === "string" && n.color.trim() ? n.color.trim() : "#0b3a2b",
      },
      shareCaption,
      downloadName:
        typeof raw.downloadName === "string" && raw.downloadName.trim()
          ? raw.downloadName.trim()
          : DEFAULT_DOWNLOAD_NAME,
    };
  }

  function extFromPath(path) {
    const match = /\.([A-Za-z0-9]+)(?:[?#].*)?$/.exec(path || "");
    return match ? match[1].toLowerCase() : "png";
  }

  function baseName(path) {
    const parts = String(path || "").split("/");
    return parts[parts.length - 1] || "frame";
  }

  /* ------------------------------------------------------------------------
     GitHub API
     ------------------------------------------------------------------------ */

  class GhError extends Error {
    constructor(message, status, context = "") {
      super(message || "GitHub request failed");
      this.name = "GhError";
      this.status = status;
      this.context = context;
    }
  }

  class FriendlyError extends Error {
    constructor(message) {
      super(message);
      this.name = "FriendlyError";
    }
  }

  function encodePath(path) {
    return String(path)
      .split("/")
      .filter((segment) => segment.length > 0)
      .map(encodeURIComponent)
      .join("/");
  }

  function repoApiPath(conn) {
    return `/repos/${encodeURIComponent(conn.owner)}/${encodeURIComponent(conn.repo)}`;
  }

  function contentsApiPath(conn, path) {
    return `${repoApiPath(conn)}/contents/${encodePath(path)}`;
  }

  async function gh(conn, method, apiPath, { body } = {}) {
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: `Bearer ${conn.token}`,
    };

    let response;
    try {
      response = await fetch(`${API_ROOT}${apiPath}`, {
        method,
        headers,
        cache: "no-store",
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (_) {
      throw new GhError("network", 0);
    }

    if (!response.ok) {
      let message = "";
      try {
        const data = await response.json();
        if (data && typeof data.message === "string") message = data.message;
      } catch (_) {
        /* ignore non-JSON errors */
      }
      throw new GhError(message || `GitHub request failed (${response.status})`, response.status);
    }

    return response.json();
  }

  async function ghGetFileMeta(conn, path) {
    try {
      return await gh(conn, "GET", `${contentsApiPath(conn, path)}?ref=${encodeURIComponent(conn.branch)}`);
    } catch (error) {
      if (error instanceof GhError && error.status === 404) return null;
      throw error;
    }
  }

  async function ghPutFile(conn, path, base64, message, sha) {
    const body = { message, content: base64, branch: conn.branch };
    if (sha) body.sha = sha;
    return gh(conn, "PUT", contentsApiPath(conn, path), { body });
  }

  function describeGitHubError(error, conn, fallbackContext = "connect") {
    if (error instanceof FriendlyError) return error.message;
    if (!(error instanceof GhError)) {
      console.warn("Unexpected error", error);
      return "Something went wrong while talking to GitHub. Please try again.";
    }

    const repoLabel = conn ? `${conn.owner}/${conn.repo}` : "this repository";
    const context = error.context || fallbackContext;

    if (error.status === 0) {
      return "Couldn’t reach GitHub. Check your internet connection and try again.";
    }
    if (error.status === 401) {
      return "GitHub didn’t accept that token. Check that it hasn’t expired, paste it again, and retry.";
    }
    if (error.status === 403) {
      if (/rate limit/i.test(error.message)) {
        return "GitHub’s API rate limit was reached for this token. Wait a little while, then try again.";
      }
      return `GitHub refused access to ${repoLabel}. Check that the token can access this repository and has “Contents: Read and write” permission.`;
    }
    if (error.status === 404) {
      if (context === "config") {
        return `We couldn’t find config.json in ${repoLabel} on branch “${conn.branch}”. Check the repository and branch name, and that the token can access it.`;
      }
      if (context === "write") {
        return `GitHub couldn’t find ${repoLabel} or branch “${conn.branch}”, or the token doesn’t have permission to write there. Check the connection details and Contents permission.`;
      }
      return `We couldn’t find ${repoLabel} on branch “${conn.branch}”. Check the owner, repository name, branch, and that the token can access it.`;
    }
    if (error.status === 409) {
      return "config.json changed somewhere else since this page loaded. Reload the editor, then apply your changes again.";
    }
    if (error.status === 422) {
      return `GitHub couldn’t save the change${error.message ? `: ${error.message}` : "."}`;
    }
    return `GitHub returned an error${error.message ? `: ${error.message}` : "."}`;
  }

  /* ------------------------------------------------------------------------
     Images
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

  function loadPreviewImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("preview-load-failed"));
      img.src = url;
    });
  }

  function imageDimensions(image) {
    return {
      width: image.naturalWidth || image.width || 0,
      height: image.naturalHeight || image.height || 0,
    };
  }

  /* ------------------------------------------------------------------------
     Geometry
     ------------------------------------------------------------------------ */

  function validRect(raw, frameW = state.frameW, frameH = state.frameH) {
    if (!raw) return null;
    const { x, y, w, h } = raw;
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
    const minW = Math.min(MIN_RECT, frameW);
    const minH = Math.min(MIN_RECT, frameH);
    const width = clamp(Math.round(w), minW, frameW);
    const height = clamp(Math.round(h), minH, frameH);
    return {
      x: clamp(Math.round(x), 0, frameW - width),
      y: clamp(Math.round(y), 0, frameH - height),
      w: width,
      h: height,
    };
  }

  function validNameBox(raw, frameW = state.frameW, frameH = state.frameH) {
    if (!raw) return null;
    const { x, y, w, h } = raw;
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) return null;
    const minW = Math.min(MIN_NAME_W, frameW);
    const minH = Math.min(MIN_NAME_H, frameH);
    const width = clamp(Math.round(w), minW, frameW);
    const height = clamp(Math.round(h), minH, frameH);
    return {
      x: clamp(Math.round(x), 0, frameW - width),
      y: clamp(Math.round(y), 0, frameH - height),
      w: width,
      h: height,
    };
  }

  function syncRectInputs() {
    els.rectX.value = String(state.rect.x);
    els.rectY.value = String(state.rect.y);
    els.rectW.value = String(state.rect.w);
    els.rectH.value = String(state.rect.h);
  }

  function positionCropBox() {
    if (!state.frameW || !state.frameH) return;
    const { x, y, w, h } = state.rect;
    els.cropBox.style.left = `${((x / state.frameW) * 100).toFixed(3)}%`;
    els.cropBox.style.top = `${((y / state.frameH) * 100).toFixed(3)}%`;
    els.cropBox.style.width = `${((w / state.frameW) * 100).toFixed(3)}%`;
    els.cropBox.style.height = `${((h / state.frameH) * 100).toFixed(3)}%`;
    els.cropSizeLabel.textContent = `${w} × ${h}`;
    els.cropBox.setAttribute(
      "aria-label",
      `Photo window at ${x}, ${y}, ${w} pixels wide and ${h} pixels tall. Drag with a pointer, or use the arrow keys to move it.`
    );
  }

  function readRectInputs() {
    const values = rectInputs.map((input) => {
      const raw = input.value.trim();
      return raw === "" ? NaN : Number(raw);
    });
    if (values.some((value) => !Number.isFinite(value))) return null;
    return { x: values[0], y: values[1], w: values[2], h: values[3] };
  }

  function syncNameInputs() {
    els.nameX.value = String(state.nameBox.x);
    els.nameY.value = String(state.nameBox.y);
    els.nameW.value = String(state.nameBox.w);
    els.nameH.value = String(state.nameBox.h);
  }

  function readNameInputs() {
    const values = nameInputs.map((input) => {
      const raw = input.value.trim();
      return raw === "" ? NaN : Number(raw);
    });
    if (values.some((value) => !Number.isFinite(value))) return null;
    return { x: values[0], y: values[1], w: values[2], h: values[3] };
  }

  function positionNameBoxPreview() {
    if (!state.frameW || !state.frameH || !state.nameBox) return;
    const { x, y, w, h } = state.nameBox;
    els.nameBoxPreview.style.left = `${((x / state.frameW) * 100).toFixed(3)}%`;
    els.nameBoxPreview.style.top = `${((y / state.frameH) * 100).toFixed(3)}%`;
    els.nameBoxPreview.style.width = `${((w / state.frameW) * 100).toFixed(3)}%`;
    els.nameBoxPreview.style.height = `${((h / state.frameH) * 100).toFixed(3)}%`;

    const boxW = els.nameBoxPreview.clientWidth || 1;
    const boxH = els.nameBoxPreview.clientHeight || 1;
    const sample = els.nameBoxSample.textContent || "Name";
    const byHeight = boxH * 0.62;
    const byWidth = boxW / Math.max(1, sample.length * 0.62);
    els.nameBoxSample.style.fontSize = `${Math.max(7, Math.min(22, byHeight, byWidth))}px`;
  }

  /* ------------------------------------------------------------------------
     Frame sampling + transparency check
     ------------------------------------------------------------------------ */

  function buildFrameSample(image) {
    const maxSide = 260;
    const scale = Math.min(1, maxSide / Math.max(state.frameW, state.frameH));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(state.frameW * scale));
    canvas.height = Math.max(1, Math.round(state.frameH * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    state.frameSample = { canvas, scale };
  }

  function updateTransparencyWarning() {
    const warning = els.transparencyWarning;
    if (!state.frameSample || !state.loaded) {
      warning.hidden = true;
      return;
    }

    const { canvas, scale } = state.frameSample;
    const rect = state.rect;
    const insetX = rect.w * 0.08;
    const insetY = rect.h * 0.08;
    const sx = clamp(Math.floor((rect.x + insetX) * scale), 0, canvas.width - 1);
    const sy = clamp(Math.floor((rect.y + insetY) * scale), 0, canvas.height - 1);
    const sw = clamp(Math.ceil((rect.w - insetX * 2) * scale), 1, canvas.width - sx);
    const sh = clamp(Math.ceil((rect.h - insetY * 2) * scale), 1, canvas.height - sy);

    let transparent = 0;
    let total = 0;
    try {
      const data = canvas.getContext("2d").getImageData(sx, sy, sw, sh).data;
      for (let i = 3; i < data.length; i += 4) {
        total += 1;
        if (data[i] < 24) transparent += 1;
      }
    } catch (_) {
      warning.hidden = true;
      return;
    }

    const ratio = total ? transparent / total : 1;
    if (ratio < 0.55) {
      warning.hidden = false;
      if (ratio < 0.02) {
        warning.textContent =
          "Heads up: the photo window is completely covered by the frame, so the photo won’t show. Upload a PNG or WebP with a transparent window there.";
      } else {
        warning.textContent = `Heads up: only ${Math.round(ratio * 100)}% of the photo window is transparent. If the frame covers the photo, upload artwork with a fully transparent window there.`;
      }
    } else {
      warning.hidden = true;
    }
  }

  /* ------------------------------------------------------------------------
     Dirty state + snapshot
     ------------------------------------------------------------------------ */

  function currentSnapshot() {
    const pendingFrame =
      state.frame && state.frame.isNew
        ? `${state.frame.fileName}:${state.frame.blob ? state.frame.blob.size : 0}:${
            state.frame.blob ? state.frame.blob.lastModified : 0
          }:${state.frame.ext}`
        : "";
    return JSON.stringify({
      frameW: state.frameW,
      frameH: state.frameH,
      rect: [state.rect.x, state.rect.y, state.rect.w, state.rect.h],
      nameBox: [
        state.nameBox.x, state.nameBox.y, state.nameBox.w, state.nameBox.h,
        state.nameBox.maxFontSize, state.nameBox.minFontSize, state.nameBox.color,
      ],
      shareCaption: state.shareCaption,
      downloadName: state.downloadName.trim(),
      frameSrc: state.frame ? state.frame.src || "" : "",
      frameFallbackSrc: state.frame ? state.frame.fallbackSrc || "" : "",
      frameUpdatedAt: state.frame ? state.frame.updatedAt || "" : "",
      pendingFrame,
    });
  }

  function hasUnsavedChanges() {
    return state.loaded && Boolean(state.frame) && currentSnapshot() !== state.baseline;
  }

  function updateDirtyState() {
    if (!state.loaded) {
      els.dirtyDot.classList.remove("is-dirty");
      els.dirtyLabel.textContent = "Loading frame…";
      els.saveBtn.disabled = true;
      els.resetBtn.disabled = true;
      return;
    }

    const dirty = hasUnsavedChanges();
    els.dirtyDot.classList.toggle("is-dirty", dirty);
    els.dirtyLabel.textContent = state.publishing
      ? "Publishing changes…"
      : dirty
        ? "Unsaved changes"
        : "No unsaved changes";
    els.saveBtn.disabled = state.busy || !dirty;
    els.resetBtn.disabled = state.busy || !dirty;
    els.saveBtn.textContent = state.publishing ? "Publishing…" : "Publish changes";
    els.resetBtn.textContent = "Discard changes";
  }

  function setEditorBusy(busy, publishing = false) {
    state.busy = busy;
    state.publishing = Boolean(busy && publishing);
    editableControls.forEach((control) => {
      control.disabled = busy;
    });
    updateDirtyState();
  }

  /* ------------------------------------------------------------------------
     Baseline / discard snapshots
     ------------------------------------------------------------------------ */

  function captureBase() {
    return {
      config: JSON.parse(JSON.stringify(state.config)),
      frame: { ...state.frame },
      frameSample: state.frameSample,
      frameW: state.frameW,
      frameH: state.frameH,
      rect: { ...state.rect },
      nameBox: { ...state.nameBox },
      shareCaption: state.shareCaption,
      downloadName: state.downloadName,
      configSha: state.configSha,
      configShaKey: state.configShaKey,
    };
  }

  function commitCurrentAsBase() {
    const oldUrl = state.base && state.base.frame ? state.base.frame.previewUrl : "";
    state.base = captureBase();
    if (oldUrl && oldUrl !== state.frame.previewUrl) URL.revokeObjectURL(oldUrl);
    state.baseline = currentSnapshot();
    updateDirtyState();
  }

  function restoreBase() {
    const base = state.base;
    if (!base) return;
    const stagedUrl = state.frame ? state.frame.previewUrl : "";
    state.config = JSON.parse(JSON.stringify(base.config));
    state.frame = { ...base.frame };
    state.frameSample = base.frameSample;
    state.frameW = base.frameW;
    state.frameH = base.frameH;
    state.rect = { ...base.rect };
    state.nameBox = { ...base.nameBox };
    state.shareCaption = base.shareCaption;
    state.downloadName = base.downloadName;
    state.configSha = base.configSha;
    state.configShaKey = base.configShaKey;
    if (stagedUrl && stagedUrl !== base.frame.previewUrl) URL.revokeObjectURL(stagedUrl);
    renderEditor();
    state.baseline = currentSnapshot();
    updateDirtyState();
  }

  /* ------------------------------------------------------------------------
     Rendering the editor
     ------------------------------------------------------------------------ */

  function renderEditor() {
    els.framePreview.src = state.frame.previewUrl;
    els.framePreview.alt = `Current frame artwork: ${state.frame.src}`;
    els.frameStage.style.aspectRatio = `${state.frameW} / ${state.frameH}`;
    els.frameDimsChip.textContent = `${state.frameW} × ${state.frameH}`;

    els.shareCaptionInput.value = state.shareCaption;
    els.shareCaptionCount.textContent = String(state.shareCaption.length);
    els.downloadNameInput.value = state.downloadName;

    syncRectInputs();
    positionCropBox();
    syncNameInputs();
    setEditView(state.editView);
    positionNameBoxPreview();
    updateTransparencyWarning();
    updateDirtyState();
  }

  /* Two focused views: edit the photo frame or the name text box. */
  function setEditView(view) {
    const next = view === "name" ? "name" : "photo";
    state.editView = next;

    els.editTabs.forEach((tab) => {
      const active = tab.dataset.view === next;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
      tab.tabIndex = active ? 0 : -1;
    });

    els.frameStage.classList.toggle("mode-photo", next === "photo");
    els.frameStage.classList.toggle("mode-name", next === "name");
    els.photoCard.hidden = next !== "photo";
    els.nameCard.hidden = next !== "name";
    els.studioHelp.textContent = next === "photo"
      ? "Drag the gold box to move the photo frame and pull a corner to resize it. The photo is clipped to this rectangle."
      : "Drag the teal box to move the name text box and pull a corner to resize it. The visitor’s name is centred inside it.";

    if (next === "name") positionNameBoxPreview();
  }

  /* ------------------------------------------------------------------------
     Connection storage + dialog
     ------------------------------------------------------------------------ */

  function loadStoredConnection() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (
        data &&
        typeof data.owner === "string" && data.owner &&
        typeof data.repo === "string" && data.repo &&
        typeof data.token === "string" && data.token
      ) {
        return {
          owner: data.owner,
          repo: data.repo,
          branch: typeof data.branch === "string" && data.branch ? data.branch : "main",
          token: data.token,
        };
      }
    } catch (_) {
      /* ignore corrupt storage */
    }
    return null;
  }

  function persistConnection(conn) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(conn));
    } catch (_) {
      /* private mode / storage disabled: the session still works */
    }
  }

  function forgetStoredConnection() {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch (_) {
      /* ignore */
    }
  }

  function detectRepoFromLocation() {
    const host = window.location.hostname.toLowerCase();
    if (!host.endsWith(".github.io")) return null;
    const owner = host.slice(0, -".github.io".length);
    if (!owner) return null;
    const segments = window.location.pathname.split("/").filter(Boolean);
    const first = segments[0] || "";
    const repo = first && !first.includes(".") ? decodeURIComponent(first) : host;
    return { owner, repo, branch: "main" };
  }

  function updateConnectRepoHint() {
    const owner = els.connOwner.value.trim() || "your-account";
    const repo = els.connRepo.value.trim() || "your-repository";
    els.connectRepoHint.textContent = `${owner}/${repo}`;
  }

  function fillConnectFields() {
    const stored = state.conn || loadStoredConnection();
    const detected = detectRepoFromLocation() || {};
    const prefill = stored || detected;
    els.connOwner.value = prefill.owner || "";
    els.connRepo.value = prefill.repo || "";
    els.connBranch.value = prefill.branch || "main";
    els.connToken.value = stored ? stored.token : "";
    els.connForgetBtn.hidden = !loadStoredConnection();
    updateConnectRepoHint();
  }

  function openConnectDialog(message = "", type = "error") {
    fillConnectFields();
    setConnectMessage(message, type);
    if (!els.connectDialog.open) {
      if (typeof els.connectDialog.showModal === "function") els.connectDialog.showModal();
      else els.connectDialog.setAttribute("open", "");
    }
    window.requestAnimationFrame(() => {
      (els.connOwner.value.trim() ? els.connToken : els.connOwner).focus({ preventScroll: true });
    });
  }

  function closeConnectDialog(force = false) {
    if (state.busy && !force) return;
    if (els.connectDialog.open) els.connectDialog.close();
    clearConnectMessage();
  }

  function readConnectionForm() {
    const owner = els.connOwner.value.trim().replace(/^@/, "");
    const repo = els.connRepo.value.trim().replace(/\.git$/i, "");
    const branch = els.connBranch.value.trim() || "main";
    const token = els.connToken.value.trim();

    if (!owner) throw new FriendlyError("Add the GitHub username or organisation that owns the repository.");
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)) {
      throw new FriendlyError("That repository owner doesn’t look right. Use the GitHub username or organisation, without spaces.");
    }
    if (!repo) throw new FriendlyError("Add the repository name.");
    if (!/^[A-Za-z0-9._-]+$/.test(repo) || repo === "." || repo === "..") {
      throw new FriendlyError("That repository name doesn’t look right. Use letters, numbers, dots, dashes or underscores.");
    }
    if (!branch || /[\s~^:?*[\]\\]/.test(branch) || branch.startsWith("/") || branch.endsWith("/")) {
      throw new FriendlyError("That branch name doesn’t look right. Use the branch your host publishes from, usually “main”.");
    }
    if (!token) {
      throw new FriendlyError("Paste a fine-grained GitHub token with Contents: Read and write permission for this repository.");
    }
    return { owner, repo, branch, token };
  }

  /* ------------------------------------------------------------------------
     Local draft loading (no credentials needed)
     ------------------------------------------------------------------------ */

  async function fetchLocalFrame(config) {
    const sources = [config.frame.src];
    if (config.frame.fallbackSrc && config.frame.fallbackSrc !== config.frame.src) {
      sources.push(config.frame.fallbackSrc);
    }
    let lastError = null;

    for (const source of sources) {
      let objectUrl = "";
      try {
        const url = new URL(source, window.location.href);
        if (url.origin !== window.location.origin) throw new Error("frame-must-be-same-origin");
        if (config.frame.updatedAt) url.searchParams.set("v", config.frame.updatedAt);
        const response = await fetch(url.href, { cache: "no-store" });
        if (!response.ok) throw new Error(`frame-http-${response.status}`);
        const blob = await response.blob();
        objectUrl = URL.createObjectURL(blob);
        const image = await loadPreviewImage(objectUrl);
        const dims = imageDimensions(image);
        if (!dims.width || !dims.height) throw new Error("empty-frame");
        return { objectUrl, image };
      } catch (error) {
        lastError = error;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      }
    }
    throw lastError || new Error("frame-load-failed");
  }

  async function fetchLocalDraft() {
    const response = await fetch(`config.json?t=${Date.now()}`, { cache: "no-store" });
    if (!response.ok) throw new Error(`config-http-${response.status}`);
    const config = normalizeConfig(await response.json());
    const loaded = await fetchLocalFrame(config);
    return {
      config,
      image: loaded.image,
      frame: {
        src: config.frame.src,
        fallbackSrc: config.frame.fallbackSrc || "",
        ext: extFromPath(config.frame.src),
        previewUrl: loaded.objectUrl,
        blob: null,
        isNew: false,
        fileName: baseName(config.frame.src),
        updatedAt: config.frame.updatedAt || "",
      },
    };
  }

  async function loadLocalDraft() {
    clearDraftMessage();
    try {
      const draft = await fetchLocalDraft();
      state.config = draft.config;
      state.configSha = null;
      state.configShaKey = "";
      state.frameW = draft.config.frame.width;
      state.frameH = draft.config.frame.height;
      state.rect = {
        x: draft.config.photoRect.x,
        y: draft.config.photoRect.y,
        w: draft.config.photoRect.width,
        h: draft.config.photoRect.height,
      };
      state.nameBox = {
        x: draft.config.nameBox.x,
        y: draft.config.nameBox.y,
        w: draft.config.nameBox.width,
        h: draft.config.nameBox.height,
        maxFontSize: draft.config.nameBox.maxFontSize,
        minFontSize: draft.config.nameBox.minFontSize,
        color: draft.config.nameBox.color,
      };
      state.shareCaption = draft.config.shareCaption || "";
      state.downloadName = draft.config.downloadName || DEFAULT_DOWNLOAD_NAME;
      state.frame = draft.frame;
      buildFrameSample(draft.image);

      state.loaded = true;
      els.editor.hidden = false;
      clearSaveMessage();
      clearFrameMessage();
      clearConnectMessage();

      renderEditor();
      state.base = captureBase();
      state.baseline = currentSnapshot();
      updateDirtyState();
    } catch (error) {
      console.warn("Local draft load failed", error);
      state.loaded = false;
      els.editor.hidden = true;
      setDraftMessage(
        "The editor couldn’t load config.json or the frame from this site. Make sure the page is served over HTTP (not file://), then reload.",
        "error"
      );
      updateDirtyState();
    }
  }

  /* ------------------------------------------------------------------------
     Geometry editing
     ------------------------------------------------------------------------ */

  function onRectInput() {
    if (!state.loaded || state.busy) return;
    const raw = readRectInputs();
    if (!raw) return;
    const next = validRect(raw);
    if (!next) return;
    state.rect = next;
    positionCropBox();
    updateTransparencyWarning();
    updateDirtyState();
  }

  function onRectCommit() {
    if (!state.loaded) return;
    if (state.busy) {
      syncRectInputs();
      return;
    }
    const next = validRect(readRectInputs()) || state.rect;
    state.rect = next;
    syncRectInputs();
    positionCropBox();
    updateTransparencyWarning();
    updateDirtyState();
  }

  function onNameInput() {
    if (!state.loaded || state.busy) return;
    const raw = readNameInputs();
    if (!raw) return;
    const next = validNameBox(raw);
    if (!next) return;
    state.nameBox = { ...state.nameBox, ...next };
    positionNameBoxPreview();
    updateDirtyState();
  }

  function onNameCommit() {
    if (!state.loaded) return;
    if (state.busy) {
      syncNameInputs();
      return;
    }
    const next = validNameBox(readNameInputs());
    if (next) state.nameBox = { ...state.nameBox, ...next };
    syncNameInputs();
    positionNameBoxPreview();
    updateDirtyState();
  }

  let drag = null;

  function onBoxPointerDown(event, kind) {
    if (!state.loaded || state.busy) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;

    const box = kind === "name" ? els.nameBoxPreview : els.cropBox;
    const handleSelector = kind === "name" ? ".name-handle" : ".crop-handle";
    const handle = event.target && event.target.closest ? event.target.closest(handleSelector) : null;
    const corner = handle ? handle.dataset.corner : null;
    const source = kind === "name" ? state.nameBox : state.rect;

    drag = {
      pointerId: event.pointerId,
      kind,
      box,
      mode: corner ? "resize" : "move",
      corner: corner || "",
      startX: event.clientX,
      startY: event.clientY,
      start: { x: source.x, y: source.y, w: source.w, h: source.h },
    };

    try {
      box.setPointerCapture(event.pointerId);
    } catch (_) {
      /* ignore */
    }
    box.classList.add("is-dragging");
    box.focus({ preventScroll: true });
    event.preventDefault();
    event.stopPropagation();
  }

  function onBoxPointerMove(event) {
    if (!drag || drag.pointerId !== event.pointerId || !state.loaded || state.busy) return;

    const bounds = els.frameStage.getBoundingClientRect();
    if (!bounds.width) return;
    const scale = state.frameW / bounds.width;
    const dx = Math.round((event.clientX - drag.startX) * scale);
    const dy = Math.round((event.clientY - drag.startY) * scale);

    const fw = state.frameW;
    const fh = state.frameH;
    const isName = drag.kind === "name";
    const minW = Math.min(isName ? MIN_NAME_W : MIN_RECT, fw);
    const minH = Math.min(isName ? MIN_NAME_H : MIN_RECT, fh);
    const start = drag.start;
    let { x, y, w, h } = start;

    if (drag.mode === "move") {
      x = clamp(start.x + dx, 0, fw - start.w);
      y = clamp(start.y + dy, 0, fh - start.h);
    } else {
      const corner = drag.corner;
      let left = start.x;
      let top = start.y;
      let right = start.x + start.w;
      let bottom = start.y + start.h;

      if (corner.includes("w")) left = clamp(start.x + dx, 0, right - minW);
      if (corner.includes("e")) right = clamp(start.x + start.w + dx, left + minW, fw);
      if (corner.includes("n")) top = clamp(start.y + dy, 0, bottom - minH);
      if (corner.includes("s")) bottom = clamp(start.y + start.h + dy, top + minH, fh);

      x = left;
      y = top;
      w = right - left;
      h = bottom - top;
    }

    if (isName) {
      state.nameBox = { ...state.nameBox, x, y, w, h };
      syncNameInputs();
      positionNameBoxPreview();
    } else {
      state.rect = { x, y, w, h };
      syncRectInputs();
      positionCropBox();
      updateTransparencyWarning();
    }
    updateDirtyState();
    event.preventDefault();
  }

  function endBoxDrag(event) {
    if (!drag) return;
    if (event && event.pointerId !== undefined && event.pointerId !== drag.pointerId) return;

    const pointerId = drag.pointerId;
    const box = drag.box;
    drag = null;
    box.classList.remove("is-dragging");
    try {
      if (box.hasPointerCapture(pointerId)) box.releasePointerCapture(pointerId);
    } catch (_) {
      /* ignore */
    }
  }

  function onBoxKeyDown(event, kind) {
    if (!state.loaded || state.busy) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const step = event.shiftKey ? 16 : 4;
    let dx = 0;
    let dy = 0;

    switch (event.key) {
      case "ArrowLeft": dx = -step; break;
      case "ArrowRight": dx = step; break;
      case "ArrowUp": dy = -step; break;
      case "ArrowDown": dy = step; break;
      default: return;
    }

    event.preventDefault();

    if (kind === "name") {
      const next = validNameBox({ ...state.nameBox, x: state.nameBox.x + dx, y: state.nameBox.y + dy });
      if (!next) return;
      state.nameBox = { ...state.nameBox, ...next };
      syncNameInputs();
      positionNameBoxPreview();
    } else {
      const next = validRect({ ...state.rect, x: state.rect.x + dx, y: state.rect.y + dy });
      if (!next) return;
      state.rect = next;
      syncRectInputs();
      positionCropBox();
      updateTransparencyWarning();
    }
    updateDirtyState();
  }

  /* ------------------------------------------------------------------------
     Frame replacement (staged locally until published)
     ------------------------------------------------------------------------ */

  function uploadFrameClick() {
    if (!state.loaded || state.busy) return;
    els.frameFileInput.value = "";
    els.frameFileInput.click();
  }

  async function handleFrameFile(file) {
    if (!file || !state.loaded || state.busy) {
      els.frameFileInput.value = "";
      return;
    }

    clearFrameMessage();

    const type = (file.type || "").toLowerCase();
    const name = (file.name || "").toLowerCase();
    const ext =
      type === "image/png" || (!type && name.endsWith(".png"))
        ? "png"
        : type === "image/webp" || (!type && name.endsWith(".webp"))
          ? "webp"
          : null;

    if (!ext) {
      setFrameMessage("Use a PNG or WebP image for the frame so its transparent window stays transparent.", "error");
      els.frameFileInput.value = "";
      return;
    }
    if (file.size > MAX_FRAME_BYTES) {
      setFrameMessage("That frame image is larger than 8 MB. Export it at a smaller size and try again (1122 × 1402 works well).", "error");
      els.frameFileInput.value = "";
      return;
    }

    let image;
    try {
      image = await decodeImage(file);
    } catch (_) {
      setFrameMessage("We couldn’t open that image. Export it as a PNG or WebP and try again.", "error");
      els.frameFileInput.value = "";
      return;
    }

    const dims = imageDimensions(image);
    const width = Math.round(dims.width);
    const height = Math.round(dims.height);

    if (
      !width || !height ||
      Math.min(width, height) < MIN_FRAME_SIDE ||
      Math.max(width, height) > MAX_FRAME_SIDE
    ) {
      if (typeof image.close === "function") image.close();
      setFrameMessage(
        `Use a frame image between ${MIN_FRAME_SIDE} and ${MAX_FRAME_SIDE} pixels on each side. 1122 × 1402 is ideal.`,
        "error"
      );
      els.frameFileInput.value = "";
      return;
    }

    // Keep the photo window and the name ribbon in the same relative spots
    // when the artwork changes size.
    const oldW = state.frameW || width;
    const oldH = state.frameH || height;
    const sx = width / oldW;
    const sy = height / oldH;
    const scaledRect =
      validRect(
        {
          x: state.rect.x * sx,
          y: state.rect.y * sy,
          w: state.rect.w * sx,
          h: state.rect.h * sy,
        },
        width,
        height
      ) || validRect({ x: 0, y: 0, w: width, h: height }, width, height);

    const nb = state.nameBox;
    let nextNameBox = { ...nb };
    if (nb && nb.w > 0 && nb.h > 0) {
      const maxFont = clamp(Math.round((nb.maxFontSize || 44) * sy), 8, 200);
      const minFont = clamp(Math.round((nb.minFontSize || 16) * sy), 6, maxFont);
      const nextX = clamp(Math.round(nb.x * sx), 0, width - 1);
      const nextY = clamp(Math.round(nb.y * sy), 0, height - 1);
      nextNameBox = {
        x: nextX,
        y: nextY,
        w: clamp(Math.round(nb.w * sx), Math.min(MIN_NAME_W, width), width - nextX),
        h: clamp(Math.round(nb.h * sy), Math.min(MIN_NAME_H, height), height - nextY),
        maxFontSize: maxFont,
        minFontSize: minFont,
        color: nb.color || "#0b3a2b",
      };
    }

    const oldUrl = state.frame ? state.frame.previewUrl : "";
    const previewUrl = URL.createObjectURL(file);

    state.frameW = width;
    state.frameH = height;
    state.rect = scaledRect;
    state.nameBox = nextNameBox;
    state.frame = {
      src: (state.frame && state.frame.src) || "assets/frame." + ext,
      fallbackSrc: (state.frame && state.frame.fallbackSrc) || "",
      ext,
      previewUrl,
      blob: file,
      isNew: true,
      fileName: file.name || `frame.${ext}`,
      updatedAt: (state.frame && state.frame.updatedAt) || "",
    };

    buildFrameSample(image);
    if (typeof image.close === "function") image.close();

    // Revoke a previously staged preview, but never the saved baseline preview.
    if (oldUrl && oldUrl !== previewUrl) {
      const baselineUrl = state.base && state.base.frame ? state.base.frame.previewUrl : "";
      if (oldUrl !== baselineUrl) URL.revokeObjectURL(oldUrl);
    }

    clearSaveMessage();
    els.frameStage.style.aspectRatio = `${width} / ${height}`;
    els.frameDimsChip.textContent = `${width} × ${height}`;
    els.framePreview.src = previewUrl;
    els.framePreview.alt = `New frame artwork: ${state.frame.fileName}`;

    syncRectInputs();
    positionCropBox();
    syncNameInputs();
    positionNameBoxPreview();
    updateTransparencyWarning();
    updateDirtyState();

    setFrameMessage(
      `New ${ext.toUpperCase()} frame loaded (${width} × ${height} px). The photo window and name banner were scaled to match — publish changes to make it live.`,
      "info"
    );

    els.frameFileInput.value = "";
    els.cropBox.focus({ preventScroll: true });
  }

  /* ------------------------------------------------------------------------
     Publishing (credentials requested here, not before)
     ------------------------------------------------------------------------ */

  async function runPublish(conn) {
    setEditorBusy(true, true);
    clearSaveMessage();
    clearFrameMessage();
    setFrameMessage("");

    let commitUrl = "";

    try {
      // 1. Verify the repository / token first.
      try {
        await gh(conn, "GET", repoApiPath(conn));
      } catch (error) {
        if (error instanceof GhError) throw new GhError(error.message, error.status, "connect");
        throw error;
      }

      const connectionKey = `${conn.owner}/${conn.repo}@${conn.branch}`;
      if (state.configShaKey !== connectionKey) {
        state.configSha = null;
        state.configShaKey = "";
      }

      // 2. We need the current config.json blob SHA from the repo the first time.
      if (!state.configSha) {
        let remoteConfig;
        try {
          remoteConfig = await ghGetFileMeta(conn, "config.json");
        } catch (error) {
          if (error instanceof GhError) throw new GhError(error.message, error.status, "config");
          throw error;
        }
        if (!remoteConfig || !remoteConfig.sha) {
          throw new GhError("config.json not found", 404, "config");
        }
        state.configSha = remoteConfig.sha;
        state.configShaKey = connectionKey;
      }

      const now = new Date().toISOString();

      // 3. Upload the new frame artwork first, if one is staged.
      if (state.frame.isNew && state.frame.blob) {
        const path = `assets/frame.${state.frame.ext}`;
        const base64 = await blobToBase64(state.frame.blob);
        const existing = await ghGetFileMeta(conn, path);
        let putResponse;
        try {
          putResponse = await ghPutFile(
            conn,
            path,
            base64,
            `Update frame artwork (${state.frame.fileName || "frame"})`,
            existing ? existing.sha : undefined
          );
        } catch (error) {
          if (error instanceof GhError) throw new GhError(error.message, error.status, "write");
          throw error;
        }

        const uploadedPath =
          (putResponse && putResponse.content && putResponse.content.path) || path;
        state.frame.src = uploadedPath;
        state.frame.fallbackSrc = uploadedPath;
        state.frame.ext = extFromPath(uploadedPath) || state.frame.ext;
        state.frame.isNew = false;
        state.frame.updatedAt = now;
        state.frame.blob = null;

        if (putResponse && putResponse.commit && putResponse.commit.html_url) {
          commitUrl = putResponse.commit.html_url;
        }
      }

      // 4. Commit config.json with the photo window, name banner, message and file name.
      const updatedAt = state.frame.updatedAt || now;
      const shareCaption = state.shareCaption;
      const downloadName = state.downloadName.trim().replace(/\.(jpe?g|png)$/i, "") || DEFAULT_DOWNLOAD_NAME;
      const nb = state.nameBox;
      const configOut = {
        version: 2,
        frame: {
          src: state.frame.src,
          fallbackSrc: state.frame.fallbackSrc || state.frame.src,
          width: state.frameW,
          height: state.frameH,
          updatedAt,
        },
        photoRect: {
          x: state.rect.x,
          y: state.rect.y,
          width: state.rect.w,
          height: state.rect.h,
        },
        nameBox: {
          x: nb.x,
          y: nb.y,
          width: nb.w,
          height: nb.h,
          maxFontSize: nb.maxFontSize,
          minFontSize: nb.minFontSize,
          color: nb.color,
        },
        shareCaption,
        downloadName,
      };

      const configText = `${JSON.stringify(configOut, null, 2)}\n`;
      let configResponse;
      try {
        configResponse = await ghPutFile(
          conn,
          "config.json",
          utf8ToBase64(configText),
          "Update frame settings",
          state.configSha || undefined
        );
      } catch (error) {
        if (error instanceof GhError) throw new GhError(error.message, error.status, "write");
        throw error;
      }

      state.frame.updatedAt = updatedAt;
      state.config = configOut;
      state.shareCaption = shareCaption;
      state.downloadName = downloadName;
      els.downloadNameInput.value = downloadName;
      state.configSha =
        (configResponse && configResponse.content && configResponse.content.sha) || state.configSha;
      state.configShaKey = connectionKey;

      if (configResponse && configResponse.commit && configResponse.commit.html_url) {
        commitUrl = configResponse.commit.html_url;
      }

      commitCurrentAsBase();

      const links = commitUrl ? [{ label: "View commit ↗", href: commitUrl }] : [];
      setSaveMessage(
        "Published to GitHub. Your connected host (Cloudflare or GitHub Pages) should refresh within a minute.",
        "success",
        links
      );
      toast("Published to GitHub.", false, 3000);
    } finally {
      setEditorBusy(false, false);
    }
  }

  async function handleConnectSubmit(event) {
    event.preventDefault();
    if (state.busy) return;

    clearConnectMessage();
    let candidate;
    try {
      candidate = readConnectionForm();
    } catch (error) {
      setConnectMessage(error.message, "error");
      return;
    }

    els.connSubmitBtn.disabled = true;
    els.connCancelBtn.disabled = true;
    els.connectCloseBtn.disabled = true;
    els.connForgetBtn.disabled = true;
    els.connSubmitBtn.textContent = "Publishing…";

    try {
      await runPublish(candidate);
      state.conn = candidate;
      persistConnection(candidate);
      if (els.connectDialog.open) els.connectDialog.close();
      clearConnectMessage();
    } catch (error) {
      console.warn("Publish from dialog failed", error);
      setConnectMessage(describeGitHubError(error, candidate, "connect"), "error");
    } finally {
      els.connSubmitBtn.disabled = false;
      els.connCancelBtn.disabled = false;
      els.connectCloseBtn.disabled = false;
      els.connForgetBtn.disabled = false;
      els.connSubmitBtn.textContent = "Connect & publish";
    }
  }

  function publishChanges() {
    if (!state.loaded || state.busy || !hasUnsavedChanges()) return;

    const conn = state.conn || loadStoredConnection();
    if (!conn) {
      openConnectDialog();
      return;
    }
    state.conn = conn;

    runPublish(conn)
      .then(() => {
        persistConnection(conn);
      })
      .catch((error) => {
        console.warn("Publish failed", error);
        if (error instanceof GhError && [401, 403, 404].includes(error.status)) {
          state.conn = null;
          openConnectDialog(describeGitHubError(error, conn, "connect"), "error");
        } else {
          setSaveMessage(describeGitHubError(error, conn, "write"), "error");
        }
      });
  }

  function discardChanges() {
    if (!state.loaded || state.busy || !hasUnsavedChanges() || !state.base) return;
    restoreBase();
    setSaveMessage("Unsaved changes discarded — back to the last loaded version.", "info");
    toast("Back to the last loaded version.", false, 2600);
  }

  /* ------------------------------------------------------------------------
     Event wiring + init
     ------------------------------------------------------------------------ */

  function bindEvents() {
    els.editTabs.forEach((tab, index, tabs) => {
      tab.addEventListener("click", () => setEditView(tab.dataset.view));
      tab.addEventListener("keydown", (event) => {
        if (event.key !== "ArrowRight" && event.key !== "ArrowLeft" && event.key !== "Home" && event.key !== "End") return;
        event.preventDefault();
        let nextIndex = index;
        if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
        else if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
        else if (event.key === "Home") nextIndex = 0;
        else if (event.key === "End") nextIndex = tabs.length - 1;
        const nextTab = tabs[nextIndex];
        nextTab.focus();
        setEditView(nextTab.dataset.view);
      });
    });

    rectInputs.forEach((input) => {
      input.addEventListener("input", onRectInput);
      input.addEventListener("change", onRectCommit);
      input.addEventListener("blur", onRectCommit);
    });

    nameInputs.forEach((input) => {
      input.addEventListener("input", onNameInput);
      input.addEventListener("change", onNameCommit);
      input.addEventListener("blur", onNameCommit);
    });

    els.shareCaptionInput.addEventListener("input", () => {
      state.shareCaption = els.shareCaptionInput.value;
      els.shareCaptionCount.textContent = String(state.shareCaption.length);
      updateDirtyState();
    });

    els.downloadNameInput.addEventListener("input", () => {
      state.downloadName = els.downloadNameInput.value;
      updateDirtyState();
    });

    els.uploadFrameBtn.addEventListener("click", uploadFrameClick);
    els.frameFileInput.addEventListener("change", () => {
      const file = els.frameFileInput.files && els.frameFileInput.files[0];
      if (file) handleFrameFile(file);
      else els.frameFileInput.value = "";
    });

    els.cropBox.addEventListener("pointerdown", (event) => onBoxPointerDown(event, "rect"));
    els.nameBoxPreview.addEventListener("pointerdown", (event) => onBoxPointerDown(event, "name"));
    [els.cropBox, els.nameBoxPreview].forEach((box) => {
      box.addEventListener("pointermove", onBoxPointerMove);
      box.addEventListener("pointerup", endBoxDrag);
      box.addEventListener("pointercancel", endBoxDrag);
      box.addEventListener("lostpointercapture", endBoxDrag);
    });
    els.cropBox.addEventListener("keydown", (event) => onBoxKeyDown(event, "rect"));
    els.nameBoxPreview.addEventListener("keydown", (event) => onBoxKeyDown(event, "name"));

    els.saveBtn.addEventListener("click", publishChanges);
    els.resetBtn.addEventListener("click", discardChanges);

    // Credentials dialog
    els.connectForm.addEventListener("submit", handleConnectSubmit);
    els.connectCloseBtn.addEventListener("click", () => closeConnectDialog());
    els.connCancelBtn.addEventListener("click", () => closeConnectDialog());
    els.connectDialog.addEventListener("cancel", (event) => {
      if (state.busy) {
        event.preventDefault();
        return;
      }
      clearConnectMessage();
    });
    els.connOwner.addEventListener("input", updateConnectRepoHint);
    els.connRepo.addEventListener("input", updateConnectRepoHint);
    els.connForgetBtn.addEventListener("click", () => {
      forgetStoredConnection();
      state.conn = null;
      els.connToken.value = "";
      els.connForgetBtn.hidden = true;
      setConnectMessage("Saved token removed from this browser.", "info");
      els.connToken.focus();
    });

    window.addEventListener("resize", () => {
      if (state.loaded) positionNameBoxPreview();
    });

    window.addEventListener("beforeunload", (event) => {
      if (hasUnsavedChanges() && !state.publishing) {
        event.preventDefault();
        event.returnValue = "";
      }
    });
  }

  function init() {
    state.conn = loadStoredConnection();
    bindEvents();
    updateDirtyState();
    els.editor.hidden = true;
    loadLocalDraft();
  }

  init();
})();
