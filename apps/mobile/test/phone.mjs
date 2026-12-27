// Run after the Android build, from apps/mobile, with JAVA_HOME pointed at a JDK 21+.
import { spawnSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { join, delimiter, resolve } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { controller } from '../server/desktop.mjs'
import { decodeLink } from '../web/pairing.js'

const dir = mkdtempSync(join(tmpdir(), 'phone-test-'))
const jdk = join(process.env.JAVA_HOME, 'bin')
const cp = dir + delimiter + resolve('dist/zxing-core-3.5.3.jar')
const temp = createServer().listen(0, '127.0.0.1')
await once(temp, 'listening')
const port = temp.address().port
temp.close()
const host = controller(dir, port, '127.0.0.1', () => ['192.168.1.3'])
try {
  const result = spawnSync(
    join(jdk, 'javac'),
    ['-encoding', 'UTF-8', '-d', dir, '-cp', cp, 'android/src/Routes.java', 'test/PairProbe.java'],
    { stdio: 'inherit' },
  )
  assert.equal(result.status, 0)
  await host.command({ op: 'enable', roots: [resolve('.')] })
  const { offer } = await host.command({ op: 'issue' })
  const { address, code } = decodeLink(offer.link)
  const probe = spawn(join(jdk, 'java'), ['-cp', cp, 'dev.sirin.worky.PairProbe', String(port)], {
    stdio: ['pipe', 'inherit', 'inherit'],
  })
  probe.stdin.end([offer.qr.split(',')[1], offer.link, address, code, ''].join('\n'))
  assert.equal((await once(probe, 'exit'))[0], 0)
  assert.equal((await host.command({ op: 'status' })).devices[0].name, 'JVM test')
} finally {
  await host.stop()
  rmSync(dir, { recursive: true, force: true })
}
