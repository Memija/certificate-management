import type { ParsedCertificate } from '@/types'
import { pemToDerBytes, sanitizeFilename, triggerBlobDownload } from '@/utils/file-download'
import { translateExtensionName } from '@/utils/purpose-formatter'
import { extractDnDisplayName } from '@/utils/x509-parser'

export { pemToDerBytes, translateExtensionName, triggerBlobDownload }

export function sanitizeCertFilename(cert: ParsedCertificate): string {
  const rawBase = extractDnDisplayName(cert.subject, '') || cert.serialNumber || 'certificate'
  return sanitizeFilename(rawBase, 'certificate')
}
