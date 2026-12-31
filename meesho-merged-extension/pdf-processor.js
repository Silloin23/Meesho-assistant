/**
 * pdf-processor.js — Offline Meesho Label PDF Merger & Custom Thermal Cropper
 * Uses local libs/pdf-lib.min.js (and optional libs/pdf.min.js for smart
 * Tax Invoice boundary detection).
 */

window.MeeshoPdfProcessor = (() => {
  const PT_PER_INCH = 72;
  const PT_PER_MM = 2.83465;

  const PRESETS = {
    '4x6': { width: 4, height: 6, unit: 'in', label: '4×6' },
    '6x4': { width: 6, height: 4, unit: 'in', label: '6×4' },
    '3x5': { width: 3, height: 5, unit: 'in', label: '3×5' },
    '4x4': { width: 4, height: 4, unit: 'in', label: '4×4' }
  };

  function toPoints(value, unit) {
    const num = Number(value) || 0;
    return unit === 'mm' ? num * PT_PER_MM : num * PT_PER_INCH;
  }

  function resolveTargetDimensions({ preset, customWidth, customHeight, customUnit }) {
    if (preset && PRESETS[preset]) {
      const p = PRESETS[preset];
      return {
        widthPt: toPoints(p.width, p.unit),
        heightPt: toPoints(p.height, p.unit),
        sizeTag: preset
      };
    }
    const w = Math.max(1, Number(customWidth) || 4);
    const h = Math.max(1, Number(customHeight) || 6);
    const u = customUnit === 'mm' ? 'mm' : 'in';
    return {
      widthPt: toPoints(w, u),
      heightPt: toPoints(h, u),
      sizeTag: `${w}x${h}${u}`
    };
  }

  /**
   * Uses pdf.js to detect the Y-coordinate of the "Tax Invoice" section on a Meesho A4 label page.
   * Returns a crop box { left, bottom, right, top } in PDF points, or null if not detected.
   */
  async function detectSmartLabelCropBox(pdfJsDoc, pageIndexOneBased, pageW, pageH) {
    try {
      const page = await pdfJsDoc.getPage(pageIndexOneBased);
      const tc = await page.getTextContent();
      let minTopY = Infinity;
      let maxTopY = -Infinity;
      let minX = Infinity;
      let maxX = -Infinity;
      let descriptionY = null;
      let poRowY = null;

      for (const item of tc.items) {
        const str = (item.str || '').trim();
        if (!str) continue;
        const x = item.transform[4];
        const y = item.transform[5];
        const w = item.width || 0;

        if (x < minX) minX = x;
        if (x + w > maxX) maxX = x + w;
        if (y < minTopY) minTopY = y;
        if (y > maxTopY) maxTopY = y;

        // Cut cleanly right above the "Description | HSN | Qty" table so
        // TAX INVOICE, BILL TO / SHIP TO, Sold by, and Purchase Order No. remain visible.
        if (/^description$/i.test(str) && y < pageH * 0.65) {
          if (descriptionY === null || y > descriptionY) {
            descriptionY = y;
          }
        }
        if (/^(?:purchase\s*order\s*no\.?|invoice\s*date)$/i.test(str) && y < pageH * 0.65) {
          if (poRowY === null || y < poRowY) {
            poRowY = y;
          }
        }
      }

      const cutBaseY = descriptionY !== null
        ? descriptionY + 13
        : poRowY !== null
          ? Math.max(0, poRowY - 20)
          : null;

      if (cutBaseY !== null && cutBaseY > 0) {
        const padX = 10;
        const left = Number.isFinite(minX) ? Math.max(0, minX - padX) : 8;
        const right = Number.isFinite(maxX) ? Math.min(pageW, maxX + padX) : pageW - 8;
        const bottom = Math.max(0, cutBaseY);
        const top = Number.isFinite(maxTopY) ? Math.min(pageH, maxTopY + 22) : pageH - 6;
        if (right - left > 40 && top - bottom > 40) {
          return { left, bottom, right, top };
        }
      }
    } catch (_) {
      // Fallback to percentage crop below
    }
    return null;
  }

  function computePercentCropBox(pageW, pageH, margins) {
    const topPct = Math.min(45, Math.max(0, Number(margins?.topPct ?? 2))) / 100;
    const bottomPct = Math.min(85, Math.max(0, Number(margins?.bottomPct ?? 50))) / 100;
    const leftPct = Math.min(40, Math.max(0, Number(margins?.leftPct ?? 2))) / 100;
    const rightPct = Math.min(40, Math.max(0, Number(margins?.rightPct ?? 2))) / 100;

    const left = pageW * leftPct;
    const right = Math.max(left + 20, pageW * (1 - rightPct));
    const bottom = pageH * bottomPct;
    const top = Math.max(bottom + 20, pageH * (1 - topPct));
    return { left, bottom, right, top };
  }

  /**
   * Fetches ArrayBuffer from an auto-collected download (file:// URL) or reads a File object.
   */
  async function loadPdfArrayBuffer(source) {
    if (source.arrayBuffer) {
      return source.arrayBuffer;
    }
    if (source.file) {
      return source.file.arrayBuffer();
    }
    if (source.fileUrl) {
      let resp;
      try {
        resp = await fetch(source.fileUrl);
      } catch (err) {
        throw new Error(
          `Cannot read "${source.shortName || source.name}". Enable "Allow access to file URLs" in chrome://extensions or use the manual file picker.`
        );
      }
      if (!resp.ok) {
        throw new Error(`Failed to load "${source.shortName || source.name}" (HTTP ${resp.status}).`);
      }
      return resp.arrayBuffer();
    }
    throw new Error('Invalid PDF source.');
  }

  async function mergeAndCropLabelPdfs({
    sources,
    preset,
    customWidth,
    customHeight,
    customUnit,
    cropMode, // 'auto' | 'custom' | 'none'
    margins,
    scaleToFit = true,
    onProgress
  }) {
    if (!window.PDFLib || !window.PDFLib.PDFDocument) {
      throw new Error('pdf-lib failed to load from libs/pdf-lib.min.js.');
    }
    if (!sources || sources.length === 0) {
      throw new Error('Please select at least one Meesho label PDF.');
    }

    const { widthPt: targetW, heightPt: targetH, sizeTag } = resolveTargetDimensions({
      preset,
      customWidth,
      customHeight,
      customUnit
    });

    const mergedDoc = await window.PDFLib.PDFDocument.create();
    const totalFiles = sources.length;

    // Step 1: Merge all selected PDFs into a single merged PDFDocument first
    for (let fIdx = 0; fIdx < totalFiles; fIdx++) {
      const src = sources[fIdx];
      const fileName = src.shortName || src.name || `File ${fIdx + 1}`;
      if (onProgress) {
        onProgress({
          message: `Merging ${fIdx + 1}/${totalFiles}: ${fileName}...`,
          percent: Math.round(((fIdx + 1) / totalFiles) * 35) + 5
        });
      }

      const bytes = await loadPdfArrayBuffer(src);
      const srcDoc = await window.PDFLib.PDFDocument.load(bytes, { ignoreEncryption: true });
      const copiedPages = await mergedDoc.copyPages(srcDoc, srcDoc.getPageIndices());
      for (const page of copiedPages) {
        mergedDoc.addPage(page);
      }
    }

    const totalLabels = mergedDoc.getPageCount();
    if (totalLabels === 0) {
      throw new Error('No pages found in the selected PDF files.');
    }

    // Step 2: Crop & resize every page of the merged PDF to the target thermal size
    const mergedBytes = await mergedDoc.save();
    let pdfJsDoc = null;
    if (cropMode === 'auto' && window.pdfjsLib) {
      try {
        if (
          window.pdfjsLib.GlobalWorkerOptions &&
          !window.pdfjsLib.GlobalWorkerOptions.workerSrc &&
          typeof chrome !== 'undefined' &&
          chrome.runtime?.getURL
        ) {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('libs/pdf.worker.min.js');
        }
        pdfJsDoc = await window.pdfjsLib.getDocument({ data: new Uint8Array(mergedBytes) }).promise;
      } catch (_) {
        pdfJsDoc = null;
      }
    }

    const croppedDoc = await window.PDFLib.PDFDocument.create();
    for (let pIdx = 0; pIdx < totalLabels; pIdx++) {
      const sourcePage = mergedDoc.getPage(pIdx);
      const { width: pageW, height: pageH } = sourcePage.getSize();

      let cropBox = null;
      if (cropMode === 'auto') {
        if (pdfJsDoc) {
          cropBox = await detectSmartLabelCropBox(pdfJsDoc, pIdx + 1, pageW, pageH);
        }
        if (!cropBox) {
          // If already pre-cropped (height < 520pt, e.g. 468pt), keep full height;
          // otherwise on full A4 (842pt), cut at 47.5% from bottom (above Description).
          const defaultBottomPct = pageH < 520 ? 0.5 : 47.5;
          cropBox = computePercentCropBox(pageW, pageH, {
            topPct: 1,
            bottomPct: defaultBottomPct,
            leftPct: 1.5,
            rightPct: 1.5
          });
        }
      } else if (cropMode === 'custom') {
        cropBox = computePercentCropBox(pageW, pageH, margins);
      } else {
        cropBox = { left: 0, bottom: 0, right: pageW, top: pageH };
      }

      const cropW = Math.max(10, cropBox.right - cropBox.left);
      const cropH = Math.max(10, cropBox.top - cropBox.bottom);

      const embeddedPage = await croppedDoc.embedPage(sourcePage, cropBox);
      const outPage = croppedDoc.addPage([targetW, targetH]);

      let drawW = cropW;
      let drawH = cropH;
      if (scaleToFit) {
        const scale = Math.min(targetW / cropW, targetH / cropH);
        drawW = cropW * scale;
        drawH = cropH * scale;
      }

      const x = (targetW - drawW) / 2;
      const y = (targetH - drawH) / 2;

      outPage.drawPage(embeddedPage, { x, y, width: drawW, height: drawH });

      if (onProgress && (pIdx % 5 === 0 || pIdx === totalLabels - 1)) {
        onProgress({
          message: `Cropping merged PDF (${pIdx + 1}/${totalLabels} labels) -> ${sizeTag}...`,
          percent: Math.min(92, Math.round(((pIdx + 1) / totalLabels) * 52) + 40)
        });
      }
    }

    if (onProgress) {
      onProgress({ message: `Saving ${totalLabels} cropped label(s)...`, percent: 96 });
    }

    const finalBytes = await croppedDoc.save();
    const blob = new Blob([finalBytes], { type: 'application/pdf' });
    const blobUrl = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);
    const outFilename = `meesho_labels_merged_${sizeTag}_${dateStr}.pdf`;

    await chrome.downloads.download({
      url: blobUrl,
      filename: outFilename,
      saveAs: false
    });

    setTimeout(() => URL.revokeObjectURL(blobUrl), 30000);

    return {
      totalFiles,
      totalLabels,
      filename: outFilename,
      sizeTag
    };
  }

  return {
    PRESETS,
    mergeAndCropLabelPdfs
  };
})();
