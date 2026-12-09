import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rmSync, cpSync, existsSync, mkdirSync } from 'node:fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const distDir = resolve(rootDir, 'dist');

async function buildExtension() {
  console.log('Cleaning dist/ ...');
  if (existsSync(distDir)) {
    rmSync(distDir, { recursive: true, force: true });
  }
  mkdirSync(distDir, { recursive: true });

  // 1. Build HTML UI pages (popup, sidepanel, options) as standard ES modules
  console.log('\n[1/3] Building UI pages (popup, sidepanel, options)...');
  await build({
    root: rootDir,
    base: './',
    plugins: [react()],
    publicDir: resolve(rootDir, 'public'),
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      rollupOptions: {
        input: {
          popup: resolve(rootDir, 'src/ui/popup/index.html'),
          sidepanel: resolve(rootDir, 'src/ui/sidepanel/index.html'),
          options: resolve(rootDir, 'src/ui/options/index.html'),
        },
      },
    },
    logLevel: 'warn',
  });

  // 2. Build Background Service Worker as a single ES module
  console.log('[2/3] Building background service worker...');
  await build({
    root: rootDir,
    publicDir: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: false,
      lib: {
        entry: resolve(rootDir, 'src/background/index.ts'),
        formats: ['es'],
        fileName: () => 'background.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
    logLevel: 'warn',
  });

  // 3. Build Content Script & Provider Bridges as self-contained IIFE bundles
  const iifeEntries = [
    { entry: 'src/content/index.ts', out: 'content.js' },
    { entry: 'src/providers/chatgpt-bridge.ts', out: 'providers/chatgpt-bridge.js' },
    { entry: 'src/providers/claude-bridge.ts', out: 'providers/claude-bridge.js' },
    { entry: 'src/providers/gemini-bridge.ts', out: 'providers/gemini-bridge.js' },
  ];

  console.log('[3/3] Building content script & AI provider bridges...');
  for (const item of iifeEntries) {
    await build({
      root: rootDir,
      publicDir: false,
      build: {
        outDir: distDir,
        emptyOutDir: false,
        sourcemap: false,
        lib: {
          entry: resolve(rootDir, item.entry),
          name: 'SubTransBundle',
          formats: ['iife'],
          fileName: () => item.out,
        },
        rollupOptions: {
          output: {
            inlineDynamicImports: true,
          },
        },
      },
      logLevel: 'warn',
    });
  }

  // Ensure manifest & icons are present in dist/
  cpSync(resolve(rootDir, 'public'), distDir, { recursive: true });
  console.log('\nBuild complete! Load dist/ in chrome://extensions (Developer mode -> Load unpacked).');
}

buildExtension().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
