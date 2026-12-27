import { cpSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
mkdirSync('dist/web', { recursive: true })
cpSync('web', 'dist/web', { recursive: true })
const tokens = readFileSync('../desktop/src/styles/tokens.css', 'utf8')
const palette = tokens.slice(tokens.indexOf('[data-theme'), tokens.indexOf('/* Colours made'))
writeFileSync('dist/web/themes.css', palette)
for (const [src, dest] of [
  ['lib/xterm.js', 'xterm.js'],
  ['css/xterm.css', 'xterm.css'],
  ['LICENSE', 'xterm-license.txt'],
])
  copyFileSync('node_modules/@xterm/xterm/' + src, 'dist/web/' + dest)
for (const file of ['logo', 'logo-dark'])
  copyFileSync('../../brand/' + file + '.png', 'dist/web/' + file + '.png')
