/** A PDF's text layer (what an ATS reads; also how official notices are read). */
import { extractText, getDocumentProxy } from "unpdf";

export async function pdfText(pdf: Buffer | Uint8Array): Promise<{ text: string; pages: number }> {
  // verbosity 0: government PDFs often have quirky fonts; pdf.js warnings are noise here.
  const proxy = await getDocumentProxy(new Uint8Array(pdf), { verbosity: 0 });
  const { text, totalPages } = await extractText(proxy, { mergePages: true });
  return { text: Array.isArray(text) ? text.join("\n") : text, pages: totalPages };
}
