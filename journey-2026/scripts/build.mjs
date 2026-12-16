import { build } from 'esbuild';
await build({ entryPoints: ['src/main.js'], bundle: true, outfile: 'build/bundle.js', format: 'iife', loader: { '.json': 'json' }, minify: false, sourcemap: false, logLevel: 'info' });
