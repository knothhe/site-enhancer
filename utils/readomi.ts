/** DOM that the Readomi translation extension inserts into X posts. */
// Completed side-by-side translation. Translation-only results replace the source and are kept.
export const READOMI_BILINGUAL = '.readomi-translated-content-wrapper[data-readomi-translation-mode="bilingual"]';
// Loading spinners, streaming hover previews and error widgets are never post content.
export const READOMI_TRANSIENT = '.readomi-spinner,[data-readomi-inline-preview],.readomi-translation-error-container';
