export function decodeLink(input, decode = (value) => atob(value)) {
  const link = typeof input === 'string' ? input.trim() : ''
  if (link.length <= 2048 && /^worky:\/\/pair#[\w-]+$/.test(link)) {
    try {
      const { l, p, r, c } = JSON.parse(decode(link.split('#')[1].replaceAll('-', '+').replaceAll('_', '/')))
      if (
        typeof p === 'string' &&
        /^[0-9a-f]{64}$/.test(p) &&
        typeof c === 'string' &&
        /^[0-9a-f]{32}$/.test(c) &&
        Array.isArray(l) &&
        l.length <= 6 &&
        l.every(
          (ip) =>
            typeof ip === 'string' &&
            /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) &&
            ip.split('.').every((v) => Number(v) <= 255 && String(Number(v)) === v),
        ) &&
        typeof r === 'string' &&
        (!r || /^[a-z0-9.-]+$/.test(r)) &&
        (l.length || r)
      )
        return { address: 'worky:' + p + '|' + l.join(',') + '|' + r, code: c }
    } catch {}
  }
  throw Error('Worky에서 발급한 연결 링크를 확인하세요.')
}
