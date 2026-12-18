import { extractText, getDocumentProxy } from 'unpdf';

/** Text of each page. A scanned page comes back empty, so its quotes stay "not verified". */
export async function pdfPages(data: Uint8Array): Promise<string[]> {
  const { text } = await extractText(await getDocumentProxy(new Uint8Array(data)), { mergePages: false });
  return text;
}
