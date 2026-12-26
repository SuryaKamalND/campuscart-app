// CONCEPT: Input sanitization
// Tidies text: one Unicode form, no invisible control characters, no outer spaces.
// It keeps < and >: "price < 500" is normal text, and React escapes it when it is shown.
export const cleanText = (text) => text
  .normalize('NFC')
  .replace(/\r\n?/g, '\n')
  .replace(/[^\P{Cc}\n]/gu, '') // control characters except line breaks
  .trim();
