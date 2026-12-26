# Kannambathkara Juma Masjid — inauguration poster maker

A free, mobile-first campaign page for the renovation inauguration of **Kannambathkara Juma Masjid**. Visitors add a photo, adjust it inside the supplied inauguration frame, type their name into the ribbon banner, download the finished poster as a JPEG, and — on phones — share that poster directly to WhatsApp as an image. The website itself can be shared with the campaign caption and link.

Everything runs in the browser. Photos are never uploaded anywhere; the only files that live online are the frame artwork, settings and share message.

---

## The two screens

### 1. Home — choose a photo

- Wordmark **Kannambathkara Juma Masjid** only — no subtitle, date line or header share icons.
- Segmented **മലയാളം / English** selector. Malayalam is the default.
- The supplied inauguration frame as the single visual, with a centred **Add your photo / ഫോട്ടോ ചേർക്കൂ** prompt in the photo opening. The prompt is a real `<label for="fileInput">`, so tapping opens the phone's native photo picker inside the user gesture.
- Directly below the frame: **Share page / പേജ് പങ്കിടൂ** and **WhatsApp** buttons. Both share the website with the campaign caption and page link (not a poster).
- Footer: **© Kannambathkara Juma Masjid 2026 - 2027** (localised in Malayalam). A tiny, faint lock icon sits beside it — that is the only admin link; no admin text is shown.

### 2. Poster editor — opens after a photo is chosen

- Live preview of the frame, photo and typed name.
- One-finger drag repositions the photo; two-finger pinch, mouse wheel, the − / + buttons or the slider zoom it. No instructional “zoom and pinch” helper line is shown.
- **Name on the banner / ബാനറിലെ പേര്**: required. Typing updates the ribbon in the live preview immediately. Malayalam and Latin names both work; long names shrink to fit (44 px maximum down to 16 px in the full-size frame).
- **Download** and the poster **WhatsApp** button stay disabled until a non-blank name is entered. A helper line under the name field says “Enter a name to enable download and sharing” while the field is empty, and disappears as soon as a real name is typed; whitespace-only input keeps it visible. No “ready” confirmation message is shown after typing.
- **Download / ഡൗൺലോഡ് ചെയ്യൂ** is the primary full-width button below the controls. It exports **1122 × 1402 JPEG at quality 0.92**.
- Beneath Download there is exactly one secondary button: **Share on WhatsApp / WhatsApp-ൽ പങ്കിടൂ**. It shares the *finished poster* as an image only:
  - **Phones (Web Share API with files):** generates the JPEG and opens the native share sheet with `files: [poster.jpg]`. No caption or text is attached; choosing WhatsApp sends just the image. (This is the only web-standard way to attach a generated image — a `wa.me` link can carry text only.)
  - **Desktop / unsupported browsers:** the JPEG downloads and WhatsApp opens with no prefilled text; attach the downloaded image in WhatsApp to send it. The toast says the image was downloaded and to send just the image.
- **Change photo / ഫോട്ടോ മാറ്റൂ** swaps the photo without leaving the editor.

The share message is never displayed on the page or on the poster. It is kept in `config.json → shareCaption`, and the page's own URL is appended automatically at the end at share time:

```
പ്രിയപ്പെട്ടവരെ,

▫️▫️▫️▫️▫️▫️▫️▫️▫️▫️

നിങ്ങളുടെ ഫോട്ടോ വെച്ച് പോസ്റ്റർ നിർമ്മിച്ച് കണ്ണമ്പത്ത്കര ജുമാ മസ്ജിദിന്റെ ഉദ്ഘാടന പ്രചാരണത്തിൽ പങ്കുചേരാം!

പുതുക്കിപ്പണിത കണ്ണമ്പത്ത്കര ജുമാ മസ്ജിദിന്റെ ഉദ്ഘാടനത്തോടനുബന്ധിച്ച് നടക്കുന്ന പ്രചാരണ പരിപാടിയിൽ നിങ്ങളുടെ ഫോട്ടോ ഉപയോഗിച്ച് പോസ്റ്റർ തയ്യാറാക്കി പങ്കാളികളാകാം.

ഈ മഹത്തായ സംരംഭത്തിന്റെ സന്തോഷത്തിൽ നിങ്ങളും പങ്കുചേരൂ!

നിങ്ങളും പങ്കാളികളാകൂ…
```

…followed by a blank line and the current page URL.

---

## Mobile / iOS / Android notes

Checked in Chromium and WebKit (Safari's engine) at 390 × 844, 360 × 740, 320 × 568, 430 × 932 and 768 × 1024, plus landscape. Do a quick pass on a real iPhone and Android after deploying.

- **Picker:** `<label for="fileInput">` for both Add photo and Change photo; `accept="image/*"`, no `capture`, so the OS offers photo library and camera.
- **Decoding:** `createImageBitmap` with EXIF orientation first, `<img>` fallback. Photos over 2600 px on the long side are downscaled client-side; files up to 30 MB; JPG, PNG, WebP, HEIC (where the OS decodes it) and other image types are accepted.
- **Adjusting:** Pointer Events for drag and pinch with `touch-action: none` on the canvas; range slider and ± steppers for one-handed use.
- **Layout:** `100svh`, safe-area insets, 16 px form inputs (avoids iOS focus zoom), 44 px touch targets, single-column editor on phones. On phones the editor preview spans the full available width inside the page padding (about 358 px at a 390 px viewport); the controls, Download and WhatsApp buttons sit below it and scroll naturally.
- **Export:** `canvas.toBlob('image/jpeg', 0.92)` with a `dataURL` fallback; download uses a temporary `<a download>` blob link.
- **Performance:** home frame is a 217 KB WebP with PNG fallback; editor interactions redraw a preview-resolution canvas (≤ 1122 px wide, DPR-capped) and only the export renders the full frame.

---

## Preview locally

```bash
cd "frame Palli"
python3 -m http.server 4173
# site:  http://127.0.0.1:4173/
# admin: http://127.0.0.1:4173/admin.html
```

Serve over HTTP, not `file://` — the page fetches `config.json` and the frame, and the admin editor loads its local draft the same way.

---

## Put it online for free (GitHub Pages)

1. Create a public GitHub repository (for example `kannambathkara-frame`).
2. Push this folder's contents to `main`.
3. **Settings → Pages → Build and deployment → Deploy from a branch → `main` / `/ (root)` → Save**.
4. After a minute: `https://<username>.github.io/<repository>/`.

Cloudflare Pages and Netlify work equally well. GitHub Pages free soft limits (1 GB site, ~100 GB/month, ~10 builds/hour) are far beyond this page's needs.

### Cloudflare Workers Builds / Pages

The repo includes `wrangler.jsonc` (assets directory `.`) and `.assetsignore` (hides repo-only files) so it can also run as an assets-only Cloudflare Worker:

- Worker **Settings → Builds & Deployments**: build command `exit 0`, deploy command `npx wrangler deploy`, root directory `/`.
- For a Cloudflare **Pages** project: framework preset **None**, build command `exit 0`, output directory `/`.
- Do not use a Hugo preset (`npx hugo` / `public`); this is a static site with no build step.

Both setups redeploy automatically on every push to `main`, including commits made by the admin editor.

---

## Admin editor — hidden footer link

The footer shows **© Kannambathkara Juma Masjid 2026 - 2027** with a tiny faint lock icon beside it. That icon is the admin link; the word “Admin” is not displayed anywhere on the public site. It opens `admin.html`.

### Edit first, credentials only on Publish

- Opening `admin.html` loads the site's current `config.json` and frame into the editor **without asking for any token**. No GitHub request is made on load.
- The frame canvas has **two separate layout views**, switched with the tabs above the frame:
  - **Photo frame** — shows only the gold photo-frame overlay with corner handles and, on the right, the **Photo frame dimensions** card (X, Y, Width, Height). Drag the box to move it, drag a corner to resize it, nudge with arrow keys, or type exact pixels.
  - **Name text box** — hides the photo overlay, shows the whole frame clearly, and displays only the teal name-box overlay with its own corner handles and the **Name text box dimensions** card (X, Y, Width, Height). Drag it onto the banner, resize it, nudge with arrow keys, or type exact pixels. The sample “Name” scales inside the box exactly like the visitor's name will.
- Both overlays stay in sync with their numeric fields and with any uploaded frame.
- You can freely set:
  - **Photo frame** (`photoRect`): X, Y, Width, Height.
  - **Name text box** (`nameBox`): X, Y, Width, Height.
  - **Frame artwork:** Replace frame image (PNG or WebP, 300–3000 px per side, up to 8 MB, 1122 × 1402 recommended). Photo frame and name text box coordinates scale proportionally to the new artwork.
  - **WhatsApp share message** (up to 2000 characters; Malayalam, emoji and line breaks preserved). Used when someone shares the **website page** on WhatsApp / the share sheet; the site URL is appended automatically at runtime. The finished poster's WhatsApp share sends the image only and does not use this message.
  - **Poster file name** (the `.jpg` extension is appended).
  - A transparency warning still appears if the photo window is covered by opaque frame pixels.
- **Publish changes** is disabled until something actually changes. Pressing it:
  1. Opens a **Connect GitHub to publish** dialog and asks for repository owner, repository name, branch and a fine-grained token. (If a valid token from a previous publish is already stored in this browser, it is reused; if GitHub rejects it, the dialog opens with the error.)
  2. Commits the staged frame (if any) to `assets/frame.<png|webp>`, then `config.json` (with `nameBox`, `photoRect`, `frame`, `shareCaption`, `downloadName`).
  3. Shows “Published to GitHub. Your connected host (Cloudflare or GitHub Pages) should refresh within a minute.” with a commit link.
- **Discard changes** restores the last loaded / last published state in memory (including the original frame preview, photo box and name box) without any network request.
- **Forget saved token** inside the dialog removes credentials from the browser.

### Creating the token

1. <https://github.com/settings/personal-access-tokens/new>
2. **Repository access:** Only select repositories → this repository.
3. **Repository permissions:** **Contents: Read and write** (Metadata read-only is automatic).
4. Copy the `github_pat_…` value, paste it in the publish dialog when asked.

On `*.github.io` the dialog pre-fills owner, repository and branch (`main`); on a custom domain or another host, enter them manually. The token is stored in `localStorage` on this device only (`framePalli.admin.v1`) and is sent only to `api.github.com`. Use **Forget saved token** on shared computers and revoke tokens on GitHub if needed.

---

## How the supplied frame was prepared

The uploaded frame (`assets/frame-source.png`, 1122 × 1402) had its photo opening painted as a flat grey checkerboard, so it couldn't be used directly as an overlay. `tools/build_frame.py` converts it into a real transparent-window frame:

1. Flood-fills the connected checkerboard region from the middle of the opening (leaving the mosque, person, purple panel, lanterns, header, blank name ribbon and borders untouched).
2. Removes tiny opaque compression specks left inside the opening.
3. Sets the opening's alpha to 0 and writes `assets/frame.png` (lossless fallback) and `assets/frame.webp` (quality 95, 217 KB — the file the site normally loads).

```bash
python3 tools/build_frame.py     # frame-source.png -> frame.png + frame.webp
python3 tools/make_icons.py      # masjid-illustration.png -> favicon / app icons
```

Both scripts need only Python 3 + Pillow. The icon set is built from the supplied mosque illustration (`favicon.ico` 16/32/48, PNG favicons, Apple touch icon, 192/512 px icons, maskable icon, web manifest) and the same icon doubles as the header mark.

### Geometry stored in `config.json`

| Item | Value |
| --- | --- |
| Frame | 1122 × 1402 px |
| Photo window (`photoRect`) | x 32, y 148, width 1058, height 1002 — covers the visible opening x 39–1084, y 155–1143 |
| Name banner (`nameBox`) | x 288, y 174, width 544, height 50 — centre of the blank ribbon |
| Name font | Noto Sans Malayalam 700 then Manrope, max 44 px, min 16 px, shrinks to fit, colour `#0b3a2b` |
| Export | JPEG, 1122 × 1402, quality 0.92 |

---

## `config.json`

```json
{
  "version": 2,
  "frame": {
    "src": "assets/frame.webp",
    "fallbackSrc": "assets/frame.png",
    "width": 1122,
    "height": 1402,
    "updatedAt": "2026-12-26T18:45:00.000Z"
  },
  "photoRect": { "x": 32, "y": 148, "width": 1058, "height": 1002 },
  "nameBox": {
    "x": 288, "y": 174, "width": 544, "height": 50,
    "maxFontSize": 44, "minFontSize": 16, "color": "#0b3a2b"
  },
  "shareCaption": "പ്രിയപ്പെട്ടവരെ,\n\n▫️…",
  "downloadName": "kannambathkara-juma-masjid-poster"
}
```

- `frame.updatedAt` busts browser caches after a new publish.
- `nameBox` places the typed name; `photoRect` crops/aligns the photo.
- `shareCaption` is used for every share action (image share and page share); it is never rendered publicly.
- `downloadName` is sanitised to `<name>.jpg` for downloads.

---

## Language and interface copy

- Default **Malayalam** (`<html lang="ml">`); the header selector switches to English and remembers via `localStorage` key `kjm.lang`; `?lang=ml` / `?lang=en` forces a language.
- Interface strings live in `i18n.js` (`window.KJM_I18N`); Malayalam fallbacks are also in `index.html` for first paint.
- The WhatsApp message stays in the language written in `config.json`, independent of the interface language.
- Fonts are bundled locally (no third-party CDN): Noto Serif Malayalam, Noto Sans Malayalam, Manrope, Fraunces — SIL OFL, licences in `assets/fonts/`.

---

## Optional: see who downloaded/shared and how many (free)

Two separate things you may want to measure:

1. **How many people visited the page** (no names): turn on **Cloudflare Web Analytics** for the Pages/Workers project in the Cloudflare dashboard. It is free and privacy-first, and gives page views, visitors and referrers.
2. **Which names downloaded or shared a poster** (and how many): the site has an optional, off-by-default **Google Sheet usage log**. When enabled, a row is appended only after a poster is successfully downloaded or shared to WhatsApp. Each row contains:

   ```text
   Timestamp | Name | Action (download / whatsapp_share) | Visitor ID | Page
   ```

   It does **not** send the photo, the caption, or any browsing history. The Visitor ID is a random ID kept in the visitor's browser so you can count distinct devices. Typed names are not verified — two people with the same name count as one under `COUNTUNIQUE(Name)`. Visitors who only browse, or type a name but never download/share, are not logged.

### Enable it (about 3 minutes, free)

1. Create a Google Sheet, e.g. **KJM Poster Usage**.
2. In the sheet: **Extensions → Apps Script**, delete the placeholder and paste:

   ```javascript
   function doGet() {
     return ContentService.createTextOutput('KJM usage log is running');
   }

   function doPost(e) {
     try {
       const data = JSON.parse(e.postData.contents);
       const lock = LockService.getScriptLock();
       lock.waitLock(5000);
       try {
         const ss = SpreadsheetApp.getActiveSpreadsheet();
         const sheet = ss.getSheetByName('Usage') || ss.insertSheet('Usage');
         if (sheet.getLastRow() === 0) {
           sheet.appendRow(['Timestamp', 'Name', 'Action', 'Visitor ID', 'Page']);
         }
         sheet.appendRow([
           new Date(),
           String(data.name || '').slice(0, 60),
           String(data.action || '').slice(0, 30),
           String(data.visitor || '').slice(0, 40),
           String(data.page || '').slice(0, 300),
         ]);
       } finally {
         lock.releaseLock();
       }
     } catch (err) {}
     return ContentService.createTextOutput('ok');
   }
   ```

3. **Deploy → New deployment → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - Deploy, approve the authorization prompt, and copy the Web App URL ending in `/exec`.
   - Opening that URL in a browser should show `KJM usage log is running`. If it shows a script error, fix the code and redeploy a new version.
4. Open `analytics-config.js` in the repo (GitHub web editor or locally) and paste it:

   ```javascript
   window.KJM_USAGE_LOG_URL = "https://script.google.com/macros/s/…/exec";
   ```

   Commit the change. Cloudflare redeploys in about a minute. (The admin editor does not touch this file, so future frame/caption publishes keep the endpoint.)
5. Make a test poster with a name, download it, and check the **Usage** tab of your sheet — a new row appears in a few seconds.

To turn logging off again, set the URL back to `""` and commit.

### Counting in Google Sheets

| What | Formula (assuming rows start at 2) |
| --- | --- |
| Total completed uses | `=COUNTA(B2:B)` |
| Unique names | `=COUNTUNIQUE(B2:B)` |
| Unique devices | `=COUNTUNIQUE(D2:D)` |
| Downloads | `=COUNTIF(C2:C,"download")` |
| WhatsApp shares | `=COUNTIF(C2:C,"whatsapp_share")` |
| Per-name breakdown | Insert → Pivot table: Rows = `Name`, Columns = `Action`, Values = `COUNTA(Action)` |

> The Apps Script URL is visible in the public `analytics-config.js` file. It is fine for a community counter, but treat rows as unverified (anyone could technically post to the endpoint). Do not put secrets in the sheet. Leave the URL empty to collect nothing.

---

## Design direction (unslop pass)

The redesign used the installed [`heydamir/unslop`](https://github.com/heydamir/unslop) skill (15.8K installs, 34K+ stars). Its five-line direction for this page:

- **Product.** A one-job poster maker for people in the Kannambathkara Juma Masjid community: add a photo, put your name on the ribbon, download, and pass the page on.
- **Character.** Devout, grounded, quietly festive.
- **World.** Kerala mosque architecture: lime-washed cream, deep green woodwork and arches, thin gold rules, lantern light, jali screens.
- **Moments.** The supplied inauguration frame is the single rich visual; the visitor's own name appears in its ribbon. Everything around it stays quiet in cream, deep green and a faint jali lattice.
- **Signature.** A repeating eight-point jali motif (taken from the frame's own pattern) in the limewash background and the empty photo niche, with one deep-green accent reserved for primary actions and active states.

Removed from the previous version: marketing hero, step cards, capsules and badges, orange/purple UI accents, gradients, glows, italic display type, uppercase tracked labels, emoji labels, the header date/title line and header share icons. Added a real two-screen flow, 4 px spacing rhythm, 10 px controls, 16 px panels, hairline borders, weight 500–600 typography, one primary action per screen, a single 8 px entrance rise, a copyright footer with a hidden lock-icon admin link, full-width mobile editor preview, image-only poster sharing, and credentials deferred until Publish.

Credit: **unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir))**, CC BY 4.0 — <https://github.com/heydamir/unslop>.

---

## Project structure

```
.
├── index.html                  # Home + editor screens
├── admin.html                  # Frame editor + publish credentials dialog
├── i18n.js                     # Malayalam + English interface strings
├── app.js                      # Upload, pan/zoom, canvas, name ribbon, export, sharing
├── analytics-config.js         # Optional Google Sheet usage-log URL (empty = off)
├── admin.js                    # Local draft editor, overlays, GitHub publish
├── styles.css                  # Public page styles (mobile-first)
├── admin.css                   # Admin styles + dialog
├── config.json                 # Frame, photo window, name banner, share message, file name
├── site.webmanifest
├── favicon.ico
├── .nojekyll
├── assets/
│   ├── frame-source.png        # Supplied frame artwork with baked checkerboard
│   ├── frame.png               # Transparent-window frame, lossless fallback
│   ├── frame.webp              # Transparent-window frame served to visitors
│   ├── jali.svg                # Eight-point lattice background tile
│   ├── masjid-illustration.png # Supplied mosque illustration (icon source)
│   ├── masjid-emblem.png       # Square crop used by the icon generator
│   ├── favicon-*.png, icon-*.png, apple-touch-icon.png
│   └── fonts/                  # WOFF2 fonts + OFL licence texts
└── tools/
    ├── build_frame.py          # Rebuilds frame.png + frame.webp
    └── make_icons.py           # Rebuilds favicon / app icon set
```

---

## Credits and licences

- Mosque frame artwork and mosque illustration: supplied for Kannambathkara Juma Masjid.
- Fraunces, Manrope, Noto Sans Malayalam and Noto Serif Malayalam: SIL Open Font License 1.1 (licence files in `assets/fonts/`).
- Design pass: **unslop** by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.
