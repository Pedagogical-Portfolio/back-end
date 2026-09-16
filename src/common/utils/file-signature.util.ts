// O Content-Type de um upload multipart é escolhido pelo cliente — não
// garante nada sobre o conteúdo real do arquivo. Sem checar a assinatura
// (magic bytes), um arquivo HTML/SVG disfarçado de imagem passa pela
// allowlist de mime type e pode acabar servido de volta como se fosse
// mesmo seguro (ex.: logo institucional, respondido com `disposition:
// inline` pra ser embutido no relatório).
type SignatureCheck = (buffer: Buffer) => boolean;

function bytesStartWith(buffer: Buffer, bytes: number[]): boolean {
  if (buffer.length < bytes.length) return false;
  return bytes.every((byte, index) => buffer[index] === byte);
}

// Contêineres (OOXML/OLE2) só confirmam "é mesmo um ZIP/OLE2" — não
// distinguem xlsx de docx internamente. A allowlist de cada chamador (que
// mime types são aceitos naquele endpoint) já decide o resto.
const SIGNATURE_CHECKS: Record<string, SignatureCheck> = {
  'image/png': (buffer) =>
    bytesStartWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  'image/jpeg': (buffer) => bytesStartWith(buffer, [0xff, 0xd8, 0xff]),
  'image/webp': (buffer) =>
    bytesStartWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP',
  'application/pdf': (buffer) =>
    bytesStartWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d]),
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': (
    buffer,
  ) => bytesStartWith(buffer, [0x50, 0x4b, 0x03, 0x04]),
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': (
    buffer,
  ) => bytesStartWith(buffer, [0x50, 0x4b, 0x03, 0x04]),
  'application/vnd.ms-excel': (buffer) =>
    bytesStartWith(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]),
};

// Mime type sem checagem de assinatura cadastrada aqui é tratado como não
// confiável (retorna false) — nunca aceito por omissão.
export function matchesFileSignature(
  buffer: Buffer,
  mimeType: string,
): boolean {
  const check = SIGNATURE_CHECKS[mimeType];
  return check ? check(buffer) : false;
}
