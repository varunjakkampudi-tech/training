import { Buffer } from 'node:buffer';

export function copyPreview(preview) {
  const owned = Buffer.alloc(preview.byteLength);
  preview.copy(owned);
  return owned;
}

export function countBackingStores(previews) {
  const stores = new Set(previews.map(preview => preview.buffer));
  return {
    logicalBytes: previews.reduce((bytes, preview) => bytes + preview.byteLength, 0),
    distinctStores: stores.size,
    backingBytes: [...stores].reduce((bytes, store) => bytes + store.byteLength, 0),
  };
}
