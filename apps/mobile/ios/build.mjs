// Bundle the shared UI as a classic script for WKWebView's local file origin.
// The iOS transport is linked at build time, so the Android APK stays independent.
import '../build.mjs'
import { build } from 'esbuild'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const out = resolve('dist/ios-web')
mkdirSync(out, { recursive: true })
for (const file of ['themes.css','base.css','mobile.css','xterm.css','xterm.js','xterm-license.txt','logo.png','logo-dark.png'])
  copyFileSync('dist/web/' + file, out + '/' + file)
copyFileSync('ios/iphone.css', out + '/iphone.css')
const html = readFileSync('web/index.html', 'utf8')
  .replace('<head>', `<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'">`)
  .replace('</head>', '<link rel="stylesheet" href="iphone.css" /></head>')
  .replace('type="module" src="app.js"', 'src="worky.js"')
  .replace(',interactive-widget=resizes-content', '')
writeFileSync(out + '/index.html', html)
await build({
  absWorkingDir: process.cwd(), bundle: true, entryPoints: ['web/app.js'],
  outfile: out + '/worky.js', target: 'safari17', format: 'iife',
  plugins: [{
    name: 'worky-ios',
    setup(builder) {
      builder.onResolve({ filter: /^\.\/api\.js$/ }, () => ({ path: resolve('ios/client.js') }))
    },
  }],
})
