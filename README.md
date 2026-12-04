# SIDO project page (preview)

Build and preview the production page locally with Node.js 20 and npm.

```bash
npm ci --include=dev
npm run build
python3 -m http.server 8000 --directory dist
```

Open `http://localhost:8000`. Jenkins deploys the contents of `dist/`. The media and WASM URLs in `assets/data/cdn.json` resolve under `https://static.cdn.inspatio.cn/sido-page/`.

For media updates, run `node scripts/prepare-cdn.mjs` from the source asset workspace. Upload the generated objects in `cdn-upload/` to `oss://inspatio-resource/sido-page/` and verify them before publishing the updated manifest. Content hashes let existing objects keep their URLs.

Paper title, authors, links and BibTeX are placeholders (TBD).
