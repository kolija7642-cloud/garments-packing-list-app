import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distSingleDir = path.resolve(rootDir, 'dist-single');
const exportDir = path.resolve(rootDir, 'github-export');

function toBase64DataUrl(relPath, mime) {
  const fullPath = path.resolve(rootDir, relPath);
  const buf = fs.readFileSync(fullPath);
  return `data:${mime};base64,${buf.toString('base64')}`;
}

console.log('Building single-file Vite bundle...');
execSync('npx vite build --config vite.singlefile.config.ts', {
  cwd: rootDir,
  stdio: 'inherit',
});

let html = fs.readFileSync(path.join(distSingleDir, 'index.html'), 'utf8');

// Inline CSS <link rel="stylesheet" ... href="/assets/...">
html = html.replace(
  /<link\s+[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi,
  (_match, href) => {
    const cleanRel = href.replace(/^\//, '');
    const cssPath = path.join(distSingleDir, cleanRel);
    if (!fs.existsSync(cssPath)) return _match;
    const css = fs.readFileSync(cssPath, 'utf8');
    return `<style>${css}</style>`;
  }
);

// Prepare inline Base64 assets for icons and app logo
const icon192DataUrl = toBase64DataUrl('public/pwa-192x192.png', 'image/png');
const icon512DataUrl = toBase64DataUrl('public/pwa-512x512.png', 'image/png');
const iconMaskable512DataUrl = toBase64DataUrl(
  'public/pwa-maskable-512x512.png',
  'image/png'
);
const appleTouchDataUrl = toBase64DataUrl('public/apple-touch-icon.png', 'image/png');
const fav32DataUrl = toBase64DataUrl('public/favicon-32x32.png', 'image/png');
const appLogoDataUrl = toBase64DataUrl(
  'src/assets/images/garments_packing_logo_1796895920139.jpg',
  'image/jpeg'
);

// Replace icon links in <head> with inline Base64 data URLs
html = html
  .replace(/href="\/apple-touch-icon\.png"/g, `href="${appleTouchDataUrl}"`)
  .replace(/href="\/pwa-192x192\.png"/g, `href="${icon192DataUrl}"`)
  .replace(/href="\/pwa-512x512\.png"/g, `href="${icon512DataUrl}"`)
  .replace(/href="\/favicon-32x32\.png"/g, `href="${fav32DataUrl}"`)
  .replace(/<link\s+rel="icon"\s+type="image\/svg\+xml"\s+href="\/icon\.svg"\s*\/?>/gi, '');

// Embed an inline Web App Manifest with Base64 PNG icons for single-file hosting
const inlineManifest = {
  name: 'garments packing list',
  short_name: 'garments packing list',
  description:
    'Printable A4 Garment Packing List, CTN Calculator, and Store Entry Workspace.',
  start_url: '.',
  display: 'standalone',
  background_color: '#1848b7',
  theme_color: '#1848b7',
  icons: [
    {
      src: icon192DataUrl,
      sizes: '192x192',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: icon512DataUrl,
      sizes: '512x512',
      type: 'image/png',
      purpose: 'any',
    },
    {
      src: iconMaskable512DataUrl,
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ],
};

const manifestDataUrl = `data:application/manifest+json;base64,${Buffer.from(
  JSON.stringify(inlineManifest),
  'utf8'
).toString('base64')}`;

html = html.replace(
  '</head>',
  `<link rel="manifest" href="${manifestDataUrl}" />\n</head>`
);

// Inline the single JS module <script type="module" ... src="/assets/...">
html = html.replace(
  /<script\s+type=["']module["'][^>]*src=["']([^"']+)["'][^>]*><\/script>/gi,
  (_match, src) => {
    const cleanRel = src.replace(/^\//, '');
    const jsPath = path.join(distSingleDir, cleanRel);
    if (!fs.existsSync(jsPath)) return _match;
    let js = fs.readFileSync(jsPath, 'utf8');
    // Inline the generated logo image path referenced in App.tsx
    js = js.split('/src/assets/images/garments_packing_logo_1796895920139.jpg').join(
      appLogoDataUrl
    );
    // Prevent premature </script> termination inside inline module script
    js = js.replace(/<\/script>/gi, '<\\/script>');
    return `<script type="module">${js}</script>`;
  }
);

fs.mkdirSync(exportDir, { recursive: true });
const outFile = path.join(exportDir, 'index.html');
fs.writeFileSync(outFile, html, 'utf8');
fs.rmSync(distSingleDir, { recursive: true, force: true });

const sizeKb = Math.round(fs.statSync(outFile).size / 1024);
console.log(`Single-file GitHub export generated at github-export/index.html (${sizeKb} KB)`);
