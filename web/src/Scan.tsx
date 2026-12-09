/**
 * مسح الباركود: the phone camera reads the code on a carton or a shelf label and
 * the app answers with the صنف it belongs to, so a movement starts from the box
 * in his hand instead of a list.
 *
 * No third-party library: the browser's own BarcodeDetector where it exists
 * (Chrome on Android, Chrome or Edge with a desk camera), and typing the code by
 * hand everywhere else. The camera is only switched on when he taps the button,
 * so no permission prompt appears just because the sheet opened. It is also the
 * only path when the page is not secure (a phone on the shop's plain-http
 * address), when the camera is refused, or when the label is torn.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchItemPage, type ItemRecord } from './api'
import { isSupplierBarcode, normaliseCode, pickByCode } from './scan-code'

type Detected = { rawValue: string }
type Detector = { detect: (source: CanvasImageSource) => Promise<Detected[]> }
type DetectorCtor = new (options?: { formats?: string[] }) => Detector

/** The browser's own reader, or nothing when it has none. */
function detectorCtor(): DetectorCtor | null {
  const found = (globalThis as { BarcodeDetector?: DetectorCtor }).BarcodeDetector
  return typeof found === 'function' ? found : null
}

type Problem = 'noDetector' | 'noCamera' | 'notFound' | 'supplier' | 'offline' | null

export function Scan({
  onClose,
  onDispatch,
  onOpenItem,
}: {
  onClose: () => void
  onDispatch: (item: ItemRecord) => void
  onOpenItem: (item: ItemRecord) => void
}) {
  const { t } = useTranslation()
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const timerRef = useRef<number | null>(null)
  const [camera, setCamera] = useState<'idle' | 'starting' | 'live'>('idle')
  const [problem, setProblem] = useState<Problem>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<ItemRecord | null>(null)

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    setCamera('idle')
  }, [])

  const resolve = useCallback(
    async (raw: string) => {
      const code = normaliseCode(raw)
      if (code === '' || busy) return
      setBusy(true)
      setProblem(null)
      try {
        const page = await fetchItemPage({ search: code, limit: 30 })
        const hit = pickByCode(page.rows, code)
        if (hit !== null) {
          setFound(hit)
          stopCamera()
        } else {
          setProblem(isSupplierBarcode(code) ? 'supplier' : 'notFound')
        }
      } catch {
        setProblem('offline')
      } finally {
        setBusy(false)
      }
    },
    [busy, stopCamera],
  )

  const startCamera = useCallback(async () => {
    setProblem(null)
    setFound(null)
    const Ctor = detectorCtor()
    if (Ctor === null) {
      setProblem('noDetector')
      return
    }
    if (navigator.mediaDevices?.getUserMedia === undefined) {
      setProblem('noCamera')
      return
    }
    setCamera('starting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      })
      streamRef.current = stream
      const video = videoRef.current
      if (video !== null) {
        video.srcObject = stream
        // Playback is started but not waited on: a stream that never paints
        // would otherwise leave the sheet saying it is still opening.
        void video.play().catch(() => undefined)
      }
      setCamera('live')
      const detector = new Ctor({ formats: ['code_128', 'code_39', 'ean_13', 'ean_8', 'qr_code'] })
      let seen = ''
      timerRef.current = window.setInterval(() => {
        const node = videoRef.current
        if (node === null || node.readyState < 2) return
        void detector
          .detect(node)
          .then((hits) => {
            const value = hits[0]?.rawValue ?? ''
            // The same label in front of the camera for half a second is one
            // reading, not twenty.
            if (value === '' || value === seen) return
            seen = value
            void resolve(value)
          })
          .catch(() => undefined)
      }, 400)
    } catch {
      setProblem('noCamera')
      setCamera('idle')
    }
  }, [resolve])

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
    },
    [],
  )

  const retry = () => {
    setFound(null)
    setProblem(null)
    void startCamera()
  }

  return (
    <div className="scan-backdrop" role="presentation" onClick={onClose}>
      <section
        className="scan-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t('scan.title')}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="scan-head">
          <h2>{t('scan.title')}</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {t('scan.close')}
          </button>
        </header>

        {found === null ? (
          <>
            <div className={`scan-camera scan-camera-${camera}`}>
              <video ref={videoRef} className="scan-video" muted playsInline />
              {camera !== 'live' && (
                <button type="button" className="btn btn-primary scan-start" onClick={() => void startCamera()}>
                  {camera === 'starting' ? t('scan.starting') : t('scan.startCamera')}
                </button>
              )}
            </div>
            <p className="scan-hint">
              {problem === null ? t('scan.hint') : t(`scan.problem.${problem}`)}
            </p>
            {camera === 'live' && (
              <p className="scan-hint scan-hint-live">{t('scan.live')}</p>
            )}
            <form
              className="scan-manual"
              onSubmit={(event) => {
                event.preventDefault()
                void resolve(typed)
              }}
            >
              <label className="field">
                <span>{t('scan.manual')}</span>
                <input
                  value={typed}
                  onChange={(event) => setTyped(event.target.value)}
                  dir="ltr"
                  autoComplete="off"
                  inputMode="text"
                  placeholder={t('scan.manualHint')}
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={busy || typed.trim() === ''}>
                {busy ? t('scan.looking') : t('scan.look')}
              </button>
            </form>
            {problem === 'noDetector' || problem === 'noCamera' ? (
              <p className="scan-note">{t('scan.cameraNote')}</p>
            ) : null}
          </>
        ) : (
          <div className="scan-found">
            <p className="scan-found-label">{t('scan.found')}</p>
            <p className="scan-found-code" dir="ltr">
              {found.code}
            </p>
            <p className="scan-found-name">{found.nameAr}</p>
            <div className="scan-actions">
              <button type="button" className="btn btn-primary" onClick={() => onDispatch(found)}>
                {t('scan.dispatch')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => onOpenItem(found)}>
                {t('scan.open')}
              </button>
            </div>
            <button type="button" className="btn btn-ghost btn-sm scan-again" onClick={retry}>
              {t('scan.again')}
            </button>
          </div>
        )}
      </section>
    </div>
  )
}
