# SIDO project page (preview)

Build and preview the production page locally with Node.js 20.19 or later and npm.

```bash
npm ci --include=dev
npm run build
python3 -m http.server 8000 --directory dist
```

Open `http://localhost:8000`. Jenkins deploys the contents of `dist/`. The media and WASM URLs in `assets/data/cdn.json` resolve under `https://static.cdn.inspatio.cn/sido-page/`.

For media updates, run `node scripts/prepare-cdn.mjs` from the source asset workspace. Upload the generated objects in `cdn-upload/` to `oss://inspatio-resource/sido-page/` and verify them before publishing the updated manifest. Content hashes let existing objects keep their URLs.

The Paper button opens `paper.html` in a new tab. The reader uses the published PDF in `assets/data/cdn.json`. A build without that entry uses the local `assets/paper.pdf` for preview.

When replacing the paper, regenerate `assets/paper-first-page.webp` from the first page of the new PDF and update the image dimensions in `paper.html`.

To serve the paper from the CDN, upload it under `sido-page/` with a content-hashed filename, `Content-Type: application/pdf` and `Content-Disposition: attachment; filename="HiFiScenes.pdf"`. Verify the CDN URL and add the filename under `assets/paper.pdf` in `assets/data/cdn.json`. The next build points the reader and download button at that URL.

BibTeX is a placeholder (TBD).
