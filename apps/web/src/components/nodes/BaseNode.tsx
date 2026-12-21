import React from 'react'
import { useWorkflowStore } from '../../store/workflowStore'
import { getNodeCatalogItem } from '../../constants/nodeCatalog'

interface BaseNodeProps {
  id: string
  nodeType?: string
  label: string
  icon?: React.ReactNode
  isValid?: boolean
  selected?: boolean
  description?: string
  children?: React.ReactNode
}

export const BaseNode: React.FC<BaseNodeProps> = ({
  id,
  nodeType,
  label,
  icon,
  isValid,
  selected,
  description,
  children,
}) => {
  const deleteNode = useWorkflowStore((state) => state.deleteNode)
  const catalogItem = getNodeCatalogItem(nodeType)

  const handleDelete = (e: React.MouseEvent) => {
    e.stopPropagation()
    deleteNode(id)
  }

  return (
    <div
      className={`
        relative px-4 py-3 min-w-[180px] group transition-all duration-200
        rounded-2xl backdrop-blur-xl shadow-lg
        ${
          selected
            ? 'bg-white/10 border-2 border-[#8A3FFC] shadow-[0_0_20px_rgba(138,63,252,0.3)]'
            : isValid === false
              ? 'bg-white/5 border border-[#FF2E63]/40 hover:bg-white/10 hover:border-[#FF2E63]/70 shadow-[0_0_15px_rgba(255,46,99,0.15)]'
              : 'bg-white/5 border border-white/10 hover:bg-white/10 hover:border-white/20'
        }
      `}
    >
      {/* Delete Button */}
      <button
        className="absolute -top-2 -right-2 w-6 h-6 bg-[#FF2E63] text-white rounded-full flex items-center justify-center text-xs opacity-0 group-hover:opacity-100 transition-all shadow-md hover:scale-110 z-10"
        onClick={handleDelete}
        title="Delete Node"
      >
        ✕
      </button>

      <div className="flex items-center mb-2 gap-1.5">
        {icon && <div className="mr-0.5 text-[#8A3FFC]">{icon}</div>}
        <div className="text-sm font-bold text-white truncate max-w-[120px]">
          {label}
        </div>
        {catalogItem && (
          <div className="relative inline-flex items-center group/tooltip nodrag">
            <button
              type="button"
              aria-label={`${catalogItem.label} 설명 보기`}
              title={`${catalogItem.label}: ${catalogItem.description}`}
              onClick={(e) => e.stopPropagation()}
              className="w-4 h-4 rounded-full bg-white/10 text-white/50 hover:text-white hover:bg-white/25 focus:text-white focus:bg-white/25 flex items-center justify-center text-[10px] font-bold flex-shrink-0 transition-colors cursor-help"
            >
              ?
            </button>
            <div
              role="tooltip"
              className="pointer-events-none opacity-0 group-hover/tooltip:opacity-100 group-focus-within/tooltip:opacity-100 transition-opacity duration-150 absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 w-64 p-3 rounded-xl bg-[#0D0E12]/95 backdrop-blur-xl border border-white/15 shadow-2xl z-50 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-white">
                  {catalogItem.label}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/10 text-white/70">
                  {catalogItem.category}
                </span>
              </div>
              <p className="text-[11px] text-white/80 leading-relaxed">
                {catalogItem.description}
              </p>
              <p className="text-[10px] text-white/45 leading-relaxed">
                {catalogItem.usageHint}
              </p>
            </div>
          </div>
        )}
        <div className="ml-auto pl-1">
          {isValid ? (
            <span className="text-[#00F5A0] text-xs">●</span>
          ) : (
            <span className="text-[#FF2E63] text-xs">●</span>
          )}
        </div>
      </div>

      {description && (
        <div className="text-[10px] text-white/50 italic mb-2 break-words max-w-[160px] border-l-2 border-white/10 pl-1.5 leading-relaxed">
          {description}
        </div>
      )}

      <div className="text-white/60 text-xs">{children}</div>
    </div>
  )
}
