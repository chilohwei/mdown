import { renderQuickLookHTML } from "../src/lib/markdown";
(globalThis as unknown as { renderQuickLookHTML: typeof renderQuickLookHTML }).renderQuickLookHTML = renderQuickLookHTML;
