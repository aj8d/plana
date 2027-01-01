import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as icons from 'lucide-react';

// Render the v17 templates' @Name[size]@ icons at build time. Only the SVG
// markup travels to the browser, with no runtime render pass on DOM updates.
function tabIcons(): Plugin {
  return {
    name: 'plana-tab-icons',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('/src/tabs/') || !id.endsWith('.js')) return;
      return code.replace(/@([A-Z][a-zA-Z0-9]*)\[(\d+)\]@/g, (_, name, size) => {
        const Icon = icons[name as keyof typeof icons] as icons.LucideIcon;
        if (!Icon) throw new Error(`Unknown icon ${name} in ${id}`);
        return renderToStaticMarkup(createElement(Icon, {
          size: Number(size), strokeWidth: 1.65, 'aria-hidden': true,
        }));
      });
    },
  };
}

export default defineConfig({ plugins: [tabIcons(), react()] });
