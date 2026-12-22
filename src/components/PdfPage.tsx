import { memo, useCallback, useEffect, useRef, useState } from 'react'
import type { PageInfo } from '../lib/pdfjs'
import type { Stroke } from '../lib/strokes'
import { DrawLayer, type Pen } from './DrawLayer'

const MAX_PIXELS = 16_000_000

type Props = {
  info: PageInfo
  index: number
  scale: number
  strokes: Stroke[]
  pen: Pen
  onAdd: (page: number, stroke: Stroke) => void
  onErase: (page: number, ids: Set<string>) => void
  onPan: (dx: number, dy: number) => void
}

export const PdfPage = memo(function PdfPage({ info, index, scale, strokes, pen, onAdd, onErase, onPan }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const holder = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root: box.current!.closest('[data-scroller]'),
      rootMargin: '800px',
    })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!near) {
      holder.current?.replaceChildren() // free the memory of far away pages
      return
    }
    let task: ReturnType<PageInfo['page']['render']> | undefined
    const timer = setTimeout(
      () => {
        const wanted = scale * window.devicePixelRatio
        const limit = Math.sqrt(MAX_PIXELS / (info.width * info.height))
        const viewport = info.page.getViewport({ scale: Math.min(wanted, limit) })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        canvas.className = 'size-full'
        task = info.page.render({ canvas, viewport })
        task.promise.then(
          () => {
            setFailed(false)
            holder.current?.replaceChildren(canvas)
          },
          (error) => error?.name !== 'RenderingCancelledException' && setFailed(true),
        )
      },
      holder.current?.hasChildNodes() ? 150 : 0, // while zooming, stretch the old picture first
    )
    return () => {
      clearTimeout(timer)
      task?.cancel()
    }
  }, [near, scale, info])

  const add = useCallback((stroke: Stroke) => onAdd(index, stroke), [onAdd, index])
  const erase = useCallback((ids: Set<string>) => onErase(index, ids), [onErase, index])

  return (
    <div
      ref={box}
      data-page={index}
      className="paper relative mx-auto shrink-0 bg-white shadow-md"
      style={{ width: info.width * scale, height: info.height * scale }}
    >
      <div ref={holder} className="absolute inset-0" />
      {failed && <p className="absolute inset-x-0 top-4 text-center text-sm text-black">This page could not be shown.</p>}
      {near && (
        <DrawLayer
          strokes={strokes}
          pen={pen}
          viewBox={`0 0 ${info.width} ${info.height}`}
          onAdd={add}
          onErase={erase}
          onPan={onPan}
        />
      )}
    </div>
  )
})
