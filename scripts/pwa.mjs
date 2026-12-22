// What makes Potluck installable (« Add to Home Screen »), read by scripts/build.mjs and by the icon script:
//   node node_modules/descaps-common/scripts/pwa-icons.mjs scripts/pwa.mjs public/icons
// The icon is the page's logo (index.html's favicon): a steaming pot on Potluck's orange.
import { textsFromCatalogs } from 'descaps-common/pwa/build';

export const icon = {
  background: '#c2410c',
  glyph:
    '<path d="M12 34h40a20 18 0 0 1-40 0z" fill="#fff"/><rect x="10" y="30" width="44" height="5" rx="2.5" fill="#fde7d6"/>' +
    '<path d="M24 24c0-4 4-4 4-8M32 24c0-4 4-4 4-8M40 24c0-4 4-4 4-8" stroke="#fde7d6" stroke-width="3" fill="none" stroke-linecap="round"/>',
};

export const app = {
  id: 'potluck',
  // The accent (style.css: --acc, also index.html's theme-color) and the page's background (--bg).
  themeColor: '#c2410c',
  backgroundColor: '#fbf7f1',
  texts: textsFromCatalogs(new URL('../locales/ui/', import.meta.url), { name: 'Potluck', description: 'page.description' }),
};
