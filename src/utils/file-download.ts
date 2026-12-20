/**
 * Shared browser download and binary/PEM byte conversion helpers.
 */

export function sanitizeFilename(raw: string, fallback = 'certificate'): string {
  const cleaned = raw
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._]+|[._]+$/g, '')
  return cleaned || fallback
}

export function binaryStringToBytes(binary: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i) & 0xff
  }
  return bytes
}

export function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const cleaned = base64.replace(/\s+/g, '')
  if (!cleaned) {
    throw new Error('Empty Base64 payload')
  }
  return binaryStringToBytes(atob(cleaned))
}

export function pemToDerBytes(pem: string): Uint8Array<ArrayBuffer> {
  const b64 = pem.replace(/-----[^\n]+-----/g, '').replace(/\s+/g, '')
  if (!b64) {
    throw new Error('Empty PEM payload')
  }
  return binaryStringToBytes(atob(b64))
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = filename
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    URL.revokeObjectURL(url)
  }
}

export function downloadTextFile(
  content: string,
  filename: string,
  mimeType = 'application/x-pem-file',
): void {
  const blob = new Blob([content], { type: mimeType })
  triggerBlobDownload(blob, filename)
}
