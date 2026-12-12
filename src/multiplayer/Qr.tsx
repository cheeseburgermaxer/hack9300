import qrcode from 'qrcode-generator'
import { useMemo } from 'react'

/** A QR code for a link, drawn as SVG (the library builds the markup from the text alone). */
export function Qr({ text, label, size = 220 }: { text: string; label: string; size?: number }) {
  const svg = useMemo(() => {
    const code = qrcode(0, 'M')
    code.addData(text)
    code.make()
    return code.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
  }, [text])
  return <div className="mp-qr" role="img" aria-label={label} style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: svg }} />
}

/** The link that opens the shared city on another device. */
export const joinUrl = () => `${window.location.origin}/#multiplayer`
