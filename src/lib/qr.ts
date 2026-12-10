/**
 * The QR square on a printed page.
 *
 * What it is for: a sheet of paper leaves the counter and nobody can tell later
 * whether it is a genuine print of the system's record or a photocopy of a
 * photocopy. The code carries the address of a page that reads the record and
 * says so, so a phone at the gate answers the question in a second.
 *
 * The code is drawn as SVG, not as a PNG, for one reason: the page is printed at
 * 300 dpi or better, and a vector square stays a square at any size while a
 * bitmap turns into a grey smudge. `qrcode` computes the modules; the path below
 * is only how they are drawn, one horizontal run per row, which keeps the markup
 * small enough to sit inside a PDF.
 */
import QRCode from 'qrcode'

/** A string safe inside an HTML attribute; the code's own text never is. */
function attribute(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export type QrOptions = {
  /** The module colour. The app's navy by default, so it sits in the furniture. */
  dark?: string
  light?: string
}

/**
 * The square, as inline SVG, with no quiet zone of its own: the page puts it on
 * a white tile and the tile's padding is the quiet zone a scanner needs.
 *
 * Error correction is M (15%): the code is printed at 12–16 mm on paper that may
 * pick up a fingerprint, and M is the level that survives that without growing
 * the square past the header band.
 */
export function qrSvg(text: string, options: QrOptions = {}): string {
  const created = QRCode.create(text, { errorCorrectionLevel: 'M' })
  const size = created.modules.size
  const modules = created.modules.data
  const runs: string[] = []

  for (let y = 0; y < size; y += 1) {
    let x = 0
    while (x < size) {
      if (modules[y * size + x] === 0) {
        x += 1
        continue
      }
      let run = 1
      while (x + run < size && modules[y * size + x + run] === 1) run += 1
      runs.push(`M${x} ${y}h${run}v1h-${run}z`)
      x += run
    }
  }

  return (
    `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges" ` +
    `role="img" aria-label="${attribute(text)}">` +
    `<rect width="${size}" height="${size}" fill="${options.light ?? '#ffffff'}"/>` +
    `<path d="${runs.join('')}" fill="${options.dark ?? '#0a2233'}"/>` +
    `</svg>`
  )
}
