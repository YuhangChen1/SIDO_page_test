import { AnnotationMode, getDocument, GlobalWorkerOptions, PDFDataRangeTransport } from '../../node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { EventBus, LinkTarget, PDFLinkService, PDFViewer } from '../../node_modules/pdfjs-dist/legacy/web/pdf_viewer.mjs';

const pdfjsRoot = new URL(document.body.dataset.pdfjsRoot, document.baseURI);
const pdfjsAsset = (path) => new URL(path, pdfjsRoot).href;
GlobalWorkerOptions.workerSrc = pdfjsAsset('legacy/build/pdf.worker.min.mjs');

const status = document.getElementById('paper-status');
const statusText = document.getElementById('paper-status-text');
const navigation = document.getElementById('paper-navigation');
const zoom = document.getElementById('paper-zoom');
const preview = document.getElementById('paper-preview');
const viewport = document.getElementById('paper-viewport');
const download = document.getElementById('paper-download');
const pageNumber = document.getElementById('paper-page-number');
const pageCount = document.getElementById('paper-page-count');
const previous = document.getElementById('paper-prev');
const next = document.getElementById('paper-next');
const rangeChunkSize = 128 * 1024;

async function openRangeTransport(url, onError) {
  const controller = new AbortController();
  const fetchRange = (begin, end) => fetch(url, {
    headers: { Range: `bytes=${begin}-${end - 1}` },
    signal: controller.signal,
  });

  // A CORS response can expose Content-Range even when Accept-Ranges is hidden.
  const first = await fetchRange(0, rangeChunkSize);
  const match = /^bytes 0-(\d+)\/(\d+)$/.exec(first.headers.get('Content-Range') ?? '');
  const length = Number(match?.[2]);
  if (first.status !== 206 || !Number.isSafeInteger(length) || length <= rangeChunkSize ||
      Number(match?.[1]) !== rangeChunkSize - 1) {
    await first.body?.cancel();
    return null;
  }
  const initialData = new Uint8Array(await first.arrayBuffer());
  if (initialData.length !== rangeChunkSize) return null;

  return new class extends PDFDataRangeTransport {
    async requestDataRange(begin, end) {
      try {
        const response = await fetchRange(begin, end);
        if (response.status !== 206 ||
            response.headers.get('Content-Range') !== `bytes ${begin}-${end - 1}/${length}`) {
          await response.body?.cancel();
          throw new Error('Unexpected PDF range response.');
        }
        const chunk = new Uint8Array(await response.arrayBuffer());
        if (chunk.length !== end - begin) throw new Error('Incomplete PDF range response.');
        if (!controller.signal.aborted) this.onDataRange(begin, chunk);
      } catch (error) {
        if (!controller.signal.aborted) onError(error);
      }
    }

    abort() {
      controller.abort();
    }
  }(length, initialData, true);
}

async function loadPaper() {
  const assets = window.paperAssets;
  if (assets.worker) {
    GlobalWorkerOptions.workerPort = assets.worker;
    assets.worker.addEventListener('error', () => showPaperError(new Error('PDF worker failed to start.')), { once: true });
  }
  statusText.textContent = 'Retrieving paper…';
  const pdfOptions = {
    docBaseUrl: download.href,
    cMapUrl: pdfjsAsset('cmaps/'),
    standardFontDataUrl: pdfjsAsset('standard_fonts/'),
    iccUrl: pdfjsAsset('iccs/'),
    wasmUrl: pdfjsAsset('wasm/'),
  };
  let loadingTask;
  const pdfReady = openRangeTransport(download.href, (error) => {
    showPaperError(error);
    loadingTask.destroy().catch(console.error);
  }).catch(() => null).then((range) => {
    loadingTask = getDocument(range ? {
      ...pdfOptions,
      range,
      rangeChunkSize,
      disableAutoFetch: true,
      disableStream: true,
    } : {
      ...pdfOptions,
      url: download.href,
    });
    return loadingTask.promise;
  });
  const [pdf] = await Promise.all([pdfReady, assets.stylesheet]);
  statusText.textContent = 'Rendering first page…';

  const eventBus = new EventBus();
  const linkService = new PDFLinkService({ eventBus, externalLinkTarget: LinkTarget.BLANK });
  const viewer = new PDFViewer({
    container: viewport,
    eventBus,
    linkService,
    annotationMode: AnnotationMode.ENABLE,
    imageResourcesPath: pdfjsAsset('legacy/web/images/'),
  });
  linkService.setViewer(viewer);

  function updatePageControls(page) {
    pageNumber.value = page;
    previous.disabled = page <= 1;
    next.disabled = page >= pdf.numPages;
  }

  const fitWidth = () => { viewer.currentScaleValue = 'page-width'; };
  eventBus.on('pagesinit', () => {
    viewport.hidden = false;
    pageCount.textContent = '/ ' + pdf.numPages;
    pageNumber.max = pdf.numPages;
    updatePageControls(viewer.currentPageNumber);
    fitWidth();

    new ResizeObserver(() => {
      if (viewer.currentScaleValue === 'page-width') fitWidth();
    }).observe(viewport);
  });
  eventBus.on('pagerendered', function showReader({ pageNumber: page, error }) {
    if (page !== 1) return;
    eventBus.off('pagerendered', showReader);
    if (error) {
      status.classList.add('is-error');
      statusText.textContent = 'The paper PDF could not be displayed.';
      return;
    }
    viewport.scrollTop = preview.scrollTop;
    preview.hidden = true;
    status.hidden = true;
    navigation.hidden = false;
    zoom.hidden = false;
  });
  eventBus.on('pagechanging', ({ pageNumber: page }) => updatePageControls(page));

  previous.addEventListener('click', () => viewer.previousPage());
  next.addEventListener('click', () => viewer.nextPage());
  pageNumber.addEventListener('change', () => {
    if (pageNumber.value && pageNumber.validity.valid) {
      viewer.currentPageNumber = pageNumber.valueAsNumber;
    }
    updatePageControls(viewer.currentPageNumber);
  });
  pageNumber.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') pageNumber.blur();
  });
  document.getElementById('paper-zoom-in').addEventListener('click', () => viewer.increaseScale());
  document.getElementById('paper-zoom-out').addEventListener('click', () => viewer.decreaseScale());
  document.getElementById('paper-fit').addEventListener('click', fitWidth);

  linkService.setDocument(pdf, download.href);
  viewer.setDocument(pdf);
  await viewer.pagesPromise;
}

function showPaperError(error) {
  preview.hidden = false;
  status.hidden = false;
  navigation.hidden = true;
  zoom.hidden = true;
  viewport.hidden = true;
  status.classList.add('is-error');
  statusText.textContent = error.missing ? 'The paper PDF is not yet available.' : 'The paper PDF could not be loaded.';
  if (!error.missing) console.error(error);
}

loadPaper().catch(showPaperError);
