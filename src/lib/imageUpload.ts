import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { generateSafeId } from './format';

export const FIRESTORE_IMAGE_PREFIX = 'firestore-img://';
const MAX_DATA_URL_LENGTH = 150000;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// Session-scoped cache so each uploaded image is fetched at most once
const imageDataUrlCache = new Map<string, string>();
const inFlightRequests = new Map<string, Promise<string | null>>();

export function isFirestoreImageRef(url: string): boolean {
  return typeof url === 'string' && url.startsWith(FIRESTORE_IMAGE_PREFIX);
}

export function extractFirestoreImageId(url: string): string {
  return url.slice(FIRESTORE_IMAGE_PREFIX.length);
}

export function getCachedFirestoreImage(url: string): string | null {
  if (!isFirestoreImageRef(url)) return url;
  return imageDataUrlCache.get(extractFirestoreImageId(url)) ?? null;
}

export async function resolveFirestoreImage(url: string): Promise<string | null> {
  if (!isFirestoreImageRef(url)) return url;
  const imageId = extractFirestoreImageId(url);
  if (!imageId) return null;

  const cached = imageDataUrlCache.get(imageId);
  if (cached) return cached;

  const pending = inFlightRequests.get(imageId);
  if (pending) return pending;

  const task = (async () => {
    try {
      const snap = await getDoc(doc(db, 'productImages', imageId));
      if (!snap.exists()) return null;
      const data = snap.data() as { dataUrl?: string };
      if (typeof data.dataUrl === 'string' && data.dataUrl.startsWith('data:image/')) {
        imageDataUrlCache.set(imageId, data.dataUrl);
        return data.dataUrl;
      }
      return null;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(imageId);
    }
  })();

  inFlightRequests.set(imageId, task);
  return task;
}

interface CompressedImageResult {
  dataUrl: string;
  mimeType: 'image/jpeg' | 'image/webp';
  sizeBytes: number;
  width: number;
  height: number;
}

function readFileAsImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

export async function compressAttachedImage(file: File): Promise<CompressedImageResult> {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    throw new Error('Please attach a JPG, PNG, or WebP product photograph.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image file is too large. Please choose an image under 15 MB.');
  }

  const img = await readFileAsImage(file);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Your browser could not prepare the image for upload.');
  }

  // Step down dimensions and quality until cleanly within Firestore bounds
  const dimensionSteps = [780, 640, 520, 420];
  const qualitySteps = [0.82, 0.72, 0.62, 0.5];

  for (const maxDim of dimensionSteps) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const targetW = Math.max(1, Math.round(img.naturalWidth * scale));
    const targetH = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.fillStyle = '#FAF9F7';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of qualitySteps) {
      const dataUrl = canvas.toDataURL('image/jpeg', q);
      if (dataUrl.length <= MAX_DATA_URL_LENGTH) {
        return {
          dataUrl,
          mimeType: 'image/jpeg',
          sizeBytes: dataUrl.length,
          width: targetW,
          height: targetH,
        };
      }
    }
  }

  throw new Error('Unable to compress this photo small enough for sync. Try a smaller image.');
}

export interface UploadedGarmentImage {
  imageRef: string;
  previewDataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
}

export async function uploadAttachedProductImage(
  sellerId: string,
  file: File
): Promise<UploadedGarmentImage> {
  const compressed = await compressAttachedImage(file);
  const imageId = generateSafeId('img');
  const path = `productImages/${imageId}`;
  const cleanName = (file.name || 'product.jpg').trim().slice(0, 120);

  try {
    await setDoc(doc(db, 'productImages', imageId), {
      imageId,
      sellerId,
      fileName: cleanName || 'product.jpg',
      mimeType: compressed.mimeType,
      dataUrl: compressed.dataUrl,
      sizeBytes: compressed.sizeBytes,
      createdAt: serverTimestamp(),
    });

    // Warm the local cache immediately for instant preview across all views
    imageDataUrlCache.set(imageId, compressed.dataUrl);

    return {
      imageRef: `${FIRESTORE_IMAGE_PREFIX}${imageId}`,
      previewDataUrl: compressed.dataUrl,
      sizeBytes: compressed.sizeBytes,
      width: compressed.width,
      height: compressed.height,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
