import React, { useState, useRef, useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { NodeCatalogItem, NodeCategory } from '../constants/nodeCatalog'

const CATEGORY_BADGE_CLASS: Record<NodeCategory, string> = {
  Trigger: 'bg-[#8A3FFC]/20 text-[#8A3FFC] border-[#8A3FFC]/30',
  Logic: 'bg-[#E02DFF]/20 text-[#E02DFF] border-[#E02DFF]/30',
  Action: 'bg-[#00F5A0]/15 text-[#00F5A0] border-[#00F5A0]/30',
}

interface TooltipCoords {
  left: number
  top?: number
  bottom?: number
}

const TOOLTIP_WIDTH = 272
const VIEWPORT_MARGIN = 12
const HEADER_SAFE_TOP = 72

const computeTooltipCoords = (
  rect: DOMRect,
  placement: 'right' | 'top'
): TooltipCoords => {
  if (placement === 'right') {
    const left = Math.min(
      rect.right + 12,
      Math.max(
        VIEWPORT_MARGIN,
        window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_MARGIN
      )
    )
    const top = Math.min(
      Math.max(rect.top - 8, HEADER_SAFE_TOP),
      Math.max(HEADER_SAFE_TOP, window.innerHeight - 150)
    )
    return { left, top }
  }

  const centeredLeft = rect.left + rect.width / 2 - TOOLTIP_WIDTH / 2
  const left = Math.min(
    Math.max(centeredLeft, VIEWPORT_MARGIN),
    Math.max(
      VIEWPORT_MARGIN,
      window.innerWidth - TOOLTIP_WIDTH - VIEWPORT_MARGIN
    )
  )

  const hasSpaceAbove = rect.top - 140 >= HEADER_SAFE_TOP
  if (hasSpaceAbove) {
    return {
      left,
      bottom: window.innerHeight - rect.top + 10,
    }
  }

  return {
    left,
    top: Math.min(
      rect.bottom + 10,
      Math.max(HEADER_SAFE_TOP, window.innerHeight - 150)
    ),
  }
}

interface BlockInfoBadgeProps {
  item: NodeCatalogItem
  placement?: 'right' | 'top'
}

export const BlockInfoBadge: React.FC<BlockInfoBadgeProps> = ({
  item,
  placement = 'top',
}) => {
  const [coords, setCoords] = useState<TooltipCoords | null>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)

  const openTooltip = () => {
    const el = buttonRef.current
    if (!el) return
    setCoords(computeTooltipCoords(el.getBoundingClientRect(), placement))
  }

  const closeTooltip = () => setCoords(null)

  useEffect(() => {
    if (!coords) return
    const handleViewportChange = () => closeTooltip()
    window.addEventListener('scroll', handleViewportChange, true)
    window.addEventListener('resize', handleViewportChange)
    return () => {
      window.removeEventListener('scroll', handleViewportChange, true)
      window.removeEventListener('resize', handleViewportChange)
    }
  }, [coords])

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`${item.label} 설명 보기`}
        title={`${item.label}: ${item.description}`}
        onClick={(e) => e.stopPropagation()}
        onMouseEnter={openTooltip}
        onMouseLeave={closeTooltip}
        onFocus={openTooltip}
        onBlur={closeTooltip}
        className="nodrag w-4 h-4 rounded-full bg-white/10 text-white/50 hover:text-white hover:bg-white/25 focus:text-white focus:bg-white/25 flex items-center justify-center text-[10px] font-bold flex-shrink-0 transition-colors cursor-help"
      >
        ?
      </button>

      {coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: 'fixed',
              width: `${TOOLTIP_WIDTH}px`,
              left: `${coords.left}px`,
              ...(coords.top !== undefined ? { top: `${coords.top}px` } : {}),
              ...(coords.bottom !== undefined
                ? { bottom: `${coords.bottom}px` }
                : {}),
              zIndex: 9999,
            }}
            className="p-3.5 rounded-2xl bg-[#0D0E12]/95 backdrop-blur-xl border border-white/15 shadow-2xl pointer-events-none space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">{item.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${CATEGORY_BADGE_CLASS[item.category]}`}
              >
                {item.category}
              </span>
            </div>
            <p className="text-xs text-white/80 leading-relaxed">
              {item.description}
            </p>
            <p className="text-[11px] text-white/45 leading-relaxed">
              {item.usageHint}
            </p>
          </div>,
          document.body
        )}
    </>
  )
}
