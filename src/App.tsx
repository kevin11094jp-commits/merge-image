import React, { useState } from 'react';
import { Upload, Download, Check, X, Loader2, Maximize2 } from 'lucide-react';
import { extractImagesFromZip, mergeImagePair, createResultZip } from './utils/imageProcessor';
import type { ProcessedImage, MergedResult } from './utils/imageProcessor';

function App() {
  const [isProcessing, setIsProcessing] = useState(false);
  const [images, setImages] = useState<ProcessedImage[]>([]);
  const [results, setResults] = useState<MergedResult[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewImage, setPreviewImage] = useState<MergedResult | null>(null);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setResults([]);
    setSelectedIds(new Set());

    try {
      const extracted = await extractImagesFromZip(file);
      console.log(`Extracted ${extracted.length} images total.`);
      setImages(extracted);

      const portraits = extracted.filter((img: ProcessedImage) => img.isPortrait);
      const landscapes = extracted.filter((img: ProcessedImage) => !img.isPortrait);

      console.log(`Processing: ${portraits.length} portraits and ${landscapes.length} landscapes.`);
      const finalResults: MergedResult[] = [];

      // Helper to process a group of images
      const processGroup = async (group: ProcessedImage[], isPortrait: boolean, prefix: string) => {
        for (let i = 0; i < group.length; i += 2) {
          if (i + 1 < group.length) {
            const img1 = group[i];
            const img2 = group[i + 1];
            try {
              const blob = await mergeImagePair(img1, img2, isPortrait);
              const dataUrl = URL.createObjectURL(blob);
              finalResults.push({
                id: `${prefix}-merged-${i}`,
                name: `merged_${img1.name.split('.')[0]}_${img2.name.split('.')[0]}.jpg`,
                dataUrl,
                blob,
                imageIds: [img1.id, img2.id]
              });
            } catch (err) {
              console.error(`Merge failed for ${prefix} pair:`, img1.name, img2.name, err);
            }
          } else {
            // Odd image - include as is
            const img = group[i];
            finalResults.push({
              id: `${prefix}-single-${i}`,
              name: img.name,
              dataUrl: img.originalUrl,
              blob: img.blob,
              imageIds: [img.id]
            });
          }
        }
      };

      await processGroup(portraits, true, 'portrait');
      await processGroup(landscapes, false, 'landscape');

      setResults(finalResults);
      // Auto-select all by default
      setSelectedIds(new Set(finalResults.map((m: MergedResult) => m.id)));
    } catch (error) {
      console.error('Processing failed:', error);
      alert('Failed to process ZIP file. Please ensure it contains valid images.');
    } finally {
      setIsProcessing(false);
    }
  };

  const toggleSelection = (id: string) => {
    setSelectedIds((prev: Set<string>) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedIds(new Set(results.map(r => r.id)));
  };

  const deselectAll = () => {
    setSelectedIds(new Set());
  };

  const downloadSelected = async () => {
    const selectedResults = results.filter((r: MergedResult) => selectedIds.has(r.id));
    if (selectedResults.length === 0) return;

    try {
      const zipBlob = await createResultZip(selectedResults);

      // Use File object to bake the filename into the data structure itself
      const file = new File([zipBlob], 'merged_results.zip', { type: 'application/zip' });
      const url = URL.createObjectURL(file);

      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);

      // Dispatch a manual MouseEvent for maximum browser compatibility
      const clickEvent = new MouseEvent('click', {
        view: window,
        bubbles: true,
        cancelable: true
      });
      a.dispatchEvent(clickEvent);

      // Longer timeout to ensure browser finishes "handshaking" the filename
      setTimeout(() => {
        if (document.body.contains(a)) {
          document.body.removeChild(a);
        }
        URL.revokeObjectURL(url);
      }, 5000);
    } catch (err) {
      console.error('Download failed:', err);
      // alert('Failed to generate ZIP for download.');
    }
  };

  return (
    <div className="container" style={{ paddingBottom: '8rem' }}>
      <header>
        <h1>MergeImage</h1>
        <p className="subtitle">Automate pairing and merging of portrait images from ZIP archives.</p>
      </header>

      {!results.length && !isProcessing && (
        <label className="uploader glass">
          <input type="file" accept=".zip" onChange={handleFileUpload} style={{ display: 'none' }} />
          <Upload size={48} style={{ color: 'var(--accent-color)', marginBottom: '1rem' }} />
          <h3>Upload ZIP Archive</h3>
          <p>Drag and drop or click to select a ZIP file containing portrait images.</p>
        </label>
      )}

      {isProcessing && (
        <div className="uploader glass" style={{ cursor: 'default' }}>
          <Loader2 size={48} className="animate-spin" style={{ color: 'var(--accent-color)', marginBottom: '1rem' }} />
          <h3>Processing Images...</h3>
          <p>Analyzing orientations and merging portrait pairs.</p>
        </div>
      )}

      {results.length > 0 && (
        <>
          <div className="grid">
            {results.map((result: MergedResult) => (
              <div
                key={result.id}
                className={`card glass ${selectedIds.has(result.id) ? 'selected' : ''}`}
                style={{ cursor: 'pointer', border: selectedIds.has(result.id) ? '1px solid var(--accent-color)' : '1px solid var(--border-color)' }}
                onClick={() => toggleSelection(result.id)}
              >
                <img src={result.dataUrl} alt={result.name} />
                <button
                  className="zoom-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPreviewImage(result);
                  }}
                  title="View full size"
                >
                  <Maximize2 size={16} />
                </button>
                <div className="card-info">
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '80%' }}>
                    {result.name}
                  </span>
                  <div className={`checkbox ${selectedIds.has(result.id) ? 'selected' : ''}`}>
                    {selectedIds.has(result.id) && <Check size={14} color="white" />}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {previewImage && (
            <div className="lightbox" onClick={() => setPreviewImage(null)}>
              <div className="lightbox-content" onClick={e => e.stopPropagation()}>
                <button className="close-btn" onClick={() => setPreviewImage(null)}>
                  <X size={24} />
                </button>
                <img src={previewImage.dataUrl} alt={previewImage.name} />
                <div className="lightbox-info">
                  <h3>{previewImage.name}</h3>
                  <a href={previewImage.dataUrl} download={previewImage.name} className="primary" style={{ padding: '0.5rem 1rem', fontSize: '0.9rem' }}>
                    <Download size={16} /> Download This Image
                  </a>
                </div>
              </div>
            </div>
          )}

          <div className="action-bar glass">
            <span style={{ marginRight: '1rem', alignSelf: 'center', fontWeight: 600 }}>
              {selectedIds.size} selected
            </span>
            {selectedIds.size < results.length ? (
              <button className="secondary" onClick={selectAll}>Select All</button>
            ) : (
              <button className="secondary" onClick={deselectAll}>Deselect All</button>
            )}
            <button
              className="primary"
              onClick={downloadSelected}
              disabled={selectedIds.size === 0}
              style={{ opacity: selectedIds.size === 0 ? 0.5 : 1 }}
            >
              <Download size={18} />
              Download ZIP
            </button>
            <button className="secondary" onClick={() => { setResults([]); setImages([]); setSelectedIds(new Set()); }}>
              <X size={18} />
              Reset
            </button>
          </div>
        </>
      )}

      {!results.length && !isProcessing && images.length > 0 && (
        <div style={{ marginTop: '2rem', textAlign: 'center' }}>
          <h3>No portrait pairs found.</h3>
          <p>Found {images.length} images total, but {images.filter((img: ProcessedImage) => !img.isPortrait).length} were not portrait-oriented (Vertical).</p>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Required: Height {'>'} Width</p>
          <button className="secondary" onClick={() => { setResults([]); setImages([]); }} style={{ margin: '1rem auto' }}>Try another file</button>
        </div>
      )}

      {!results.length && !isProcessing && images.length === 0 && (
        <div style={{ marginTop: '2rem', textAlign: 'center' }}>
          <p>No valid images found in the ZIP.</p>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Supported formats: JPG, PNG, WEBP, HEIC, HEIF</p>
        </div>
      )}
    </div>
  );
}

export default App;
