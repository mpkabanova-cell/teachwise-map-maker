/** Reading the teacher's attached material in the browser; only images go to the server for recognition. */
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MAX_CHARS = 60_000;
export const ATTACHMENT_ACCEPT = '.docx,.pdf,.jpg,.jpeg,.png';
export const ATTACHMENT_UNREADABLE = 'Не удалось прочитать файл. Проверьте, что в нём есть текст, или выберите другой файл';

const entity = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** Text of a Word document body: one line per paragraph, table cells separated by tabs. */
export function docxXmlToText(xml: string): string {
  return xml.split(/<\/w:p>/).map(paragraph => entity(
    paragraph.replace(/<w:tab\/>|<\/w:tc>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<[^>]+>/g, (_m, t?: string) => t ?? ''),
  ).trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
export function attachmentKind(file: { name: string }): 'docx' | 'pdf' | 'image' | undefined {
  const ext = file.name.toLocaleLowerCase().split('.').pop();
  return ext === 'docx' ? 'docx' : ext === 'pdf' ? 'pdf' : ext === 'jpg' || ext === 'jpeg' || ext === 'png' ? 'image' : undefined;
}
/** Why a file cannot be taken at all, or undefined when it fits the limits. */
export function attachmentProblem(file: { name: string; size: number }): string | undefined {
  if (!attachmentKind(file)) return 'Формат файла не подходит. Выберите docx, pdf, jpg или png';
  if (file.size > ATTACHMENT_MAX_BYTES) return 'Файл весит больше 10 Мб';
  return undefined;
}

async function imageDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error(ATTACHMENT_UNREADABLE);
  context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** All available text of the file; throws an Error with a message for the teacher when there is none. */
export async function extractAttachmentText(file: File): Promise<string> {
  const problem = attachmentProblem(file);
  if (problem) throw new Error(problem);
  let text = '';
  try {
    const kind = attachmentKind(file);
    if (kind === 'docx') {
      const { unzipSync, strFromU8 } = await import('fflate');
      const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: f => /^word\/(?:document|footnotes|endnotes)\.xml$/.test(f.name) });
      text = ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml'].map(name => parts[name] ? docxXmlToText(strFromU8(parts[name])) : '').filter(Boolean).join('\n\n');
    } else if (kind === 'pdf') {
      const { extractText, getDocumentProxy } = await import('unpdf');
      const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
      text = (await extractText(pdf, { mergePages: true })).text;
    } else {
      const response = await fetch('/api/attachment-text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ image: await imageDataUrl(file) }) });
      if (!response.ok) throw new Error(ATTACHMENT_UNREADABLE);
      text = ((await response.json()) as { text?: string }).text ?? '';
    }
  } catch (error) { console.error(error); throw new Error(ATTACHMENT_UNREADABLE); }
  text = text.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < 3) throw new Error(ATTACHMENT_UNREADABLE);
  return text.slice(0, ATTACHMENT_MAX_CHARS);
}
