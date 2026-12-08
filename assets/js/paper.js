import { AnnotationMode, getDocument, GlobalWorkerOptions } from '../../node_modules/pdfjs-dist/legacy/build/pdf.mjs';
import { EventBus, LinkTarget, PDFLinkService, PDFViewer } from '../../node_modules/pdfjs-dist/legacy/web/pdf_viewer.mjs';

const pdfjsRoot = new URL(document.body.dataset.pdfjsRoot, document.baseURI);
const pdfjsAsset = (path) => new URL(path, pdfjsRoot).href;
GlobalWorkerOptions.workerSrc = pdfjsAsset('legacy/build/pdf.worker.min.mjs');

const status = document.getElementById('paper-status');
const toolbar = document.getElementById('paper-toolbar');
const viewport = document.getElementById('paper-viewport');
const download = document.getElementById('paper-download');
const pageNumber = document.getElementById('paper-page-number');
const pageCount = document.getElementById('paper-page-count');
const previous = document.getElementById('paper-prev');
const next = document.getElementById('paper-next');

async function loadPaper() {
  const pdf = await getDocument({
    url: download.href,
    cMapUrl: pdfjsAsset('cmaps/'),
    standardFontDataUrl: pdfjsAsset('standard_fonts/'),
    iccUrl: pdfjsAsset('iccs/'),
    wasmUrl: pdfjsAsset('wasm/'),
  }).promise;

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
    toolbar.hidden = false;
    viewport.hidden = false;
    status.hidden = true;
    pageCount.textContent = '/ ' + pdf.numPages;
    pageNumber.max = pdf.numPages;
    updatePageControls(viewer.currentPageNumber);
    fitWidth();

    new ResizeObserver(() => {
      if (viewer.currentScaleValue === 'page-width') fitWidth();
    }).observe(viewport);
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

loadPaper().catch((error) => {
  status.hidden = false;
  toolbar.hidden = true;
  viewport.hidden = true;
  status.textContent = error.missing ? 'The paper PDF is not yet available.' : 'The paper PDF could not be loaded.';
  if (!error.missing) console.error(error);
});
