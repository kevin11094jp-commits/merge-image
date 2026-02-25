import JSZip from 'jszip';
import { heicTo } from 'heic-to';

export interface ProcessedImage {
    id: string;
    name: string;
    originalUrl: string;
    blob: Blob;
    isPortrait: boolean;
    width: number;
    height: number;
}

export interface MergedResult {
    id: string;
    name: string;
    dataUrl: string; // Used for UI display
    blob: Blob;    // Used for ZIP creation
    imageIds: string[];
}

export const extractImagesFromZip = async (file: File): Promise<ProcessedImage[]> => {
    const zip = new JSZip();
    const contents = await zip.loadAsync(file);
    console.log('ZIP Entries found:', Object.keys(contents.files));
    const images: ProcessedImage[] = [];

    const imageFiles = Object.entries(contents.files).filter(([name, zipFile]) => {
        // Exclude directories and Mac metadata files (start with ._)
        const basename = name.split('/').pop() || '';
        const isMetadata = basename.startsWith('._');
        const isSupported = !zipFile.dir && /\.(jpe?g|png|webp|heic|heif)$/i.test(name);

        if (isSupported && isMetadata) {
            console.log(`Skipping metadata file: ${name}`);
            return false;
        }

        if (!isSupported && !zipFile.dir) console.log(`Skipping non-image/unsupported: ${name}`);
        return isSupported;
    });

    for (const [name, zipFile] of imageFiles) {
        let blob = await zipFile.async('blob');

        // Handle HEIC/HEIF conversion
        if (/\.(heic|heif)$/i.test(name)) {
            console.log(`Converting HEIC/HEIF: ${name}...`);
            try {
                blob = await heicTo({
                    blob,
                    type: 'image/jpeg',
                    quality: 0.8
                });
            } catch (error) {
                console.error(`Failed to convert HEIC/HEIF: ${name}`, error);
                continue;
            }
        }

        const url = URL.createObjectURL(blob);

        const img = await loadImage(url);
        const isPortrait = img.height > img.width;

        images.push({
            id: Math.random().toString(36).substr(2, 9),
            name: name.split('/').pop()?.replace(/\.(heic|heif)$/i, '.jpg') || name,
            originalUrl: url,
            blob,
            isPortrait,
            width: img.width,
            height: img.height,
        });
    }

    return images;
};

export const loadImage = (url: string): Promise<HTMLImageElement> => {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
    });
};

export const mergeImagePair = async (img1: ProcessedImage, img2: ProcessedImage, rotate: boolean = true): Promise<Blob> => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get canvas context');

    const canvas1 = await loadImage(img1.originalUrl);
    const canvas2 = await loadImage(img2.originalUrl);

    // If rotate is true (Portraits), target width is max(heights)
    // If rotate is false (Landscapes), target width is max(widths)
    const targetWidth = rotate
        ? Math.max(img1.height, img2.height)
        : Math.max(img1.width, img2.width);

    const scale1 = rotate ? targetWidth / img1.height : targetWidth / img1.width;
    const scale2 = rotate ? targetWidth / img2.height : targetWidth / img2.width;

    const h1 = (rotate ? img1.width : img1.height) * scale1; // resulting height of first image
    const h2 = (rotate ? img2.width : img2.height) * scale2; // resulting height of second image

    canvas.width = targetWidth;
    canvas.height = h1 + h2;

    // Draw first image at top
    ctx.save();
    if (rotate) {
        ctx.translate(0, h1);
        ctx.rotate(-Math.PI / 2);
    }
    ctx.scale(scale1, scale1);
    ctx.drawImage(canvas1, 0, 0);
    ctx.restore();

    // Draw second image below it
    ctx.save();
    if (rotate) {
        ctx.translate(0, h1 + h2);
        ctx.rotate(-Math.PI / 2);
    } else {
        ctx.translate(0, h1);
    }
    ctx.scale(scale2, scale2);
    ctx.drawImage(canvas2, 0, 0);
    ctx.restore();

    return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error('Canvas toBlob failed'));
        }, 'image/jpeg', 0.9);
    });
};

export const createResultZip = async (results: MergedResult[]): Promise<Blob> => {
    const zip = new JSZip();
    for (const result of results) {
        zip.file(result.name, result.blob);
    }
    return await zip.generateAsync({
        type: 'blob',
        mimeType: 'application/zip',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 }
    });
};
