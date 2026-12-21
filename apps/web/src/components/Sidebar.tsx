import React, { useState } from 'react'
import { Button } from '@atomaton/ui'
import { GlobalSettingsModal } from './GlobalSettingsModal'
import {
  NODE_CATALOG,
  type NodeCatalogItem,
  type NodeCategory,
} from '../constants/nodeCatalog'

const TOOLBOX_SECTIONS: Array<{
  category: NodeCategory
  title: string
  titleColorClass: string
  hoverBorderClass: string
  badgeClass: string
}> = [
  {
    category: 'Trigger',
    title: 'Triggers',
    titleColorClass: 'text-[#8A3FFC]',
    hoverBorderClass: 'hover:border-[#8A3FFC]/50',
    badgeClass: 'bg-[#8A3FFC]/20 text-[#8A3FFC] border-[#8A3FFC]/30',
  },
  {
    category: 'Logic',
    title: 'Logic',
    titleColorClass: 'text-[#E02DFF]',
    hoverBorderClass: 'hover:border-[#E02DFF]/50',
    badgeClass: 'bg-[#E02DFF]/20 text-[#E02DFF] border-[#E02DFF]/30',
  },
  {
    category: 'Action',
    title: 'Actions',
    titleColorClass: 'text-[#00F5A0]',
    hoverBorderClass: 'hover:border-[#00F5A0]/50',
    badgeClass: 'bg-[#00F5A0]/15 text-[#00F5A0] border-[#00F5A0]/30',
  },
]

interface HoveredBlockTooltip {
  item: NodeCatalogItem
  top: number
  left: number
}

export const Sidebar: React.FC<{
  workflowName: string
  onChangeName: (name: string) => void
  isActive: boolean
  onChangeActive: (active: boolean) => void
  onSave: () => void
  onTest: () => void
  isSaving?: boolean
  isDirty?: boolean
}> = ({
  workflowName,
  onChangeName,
  isActive,
  onChangeActive,
  onSave,
  onTest,
  isSaving = false,
  isDirty = false,
}) => {
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [hoveredTooltip, setHoveredTooltip] =
    useState<HoveredBlockTooltip | null>(null)

  const onDragStart = (event: React.DragEvent, nodeType: string) => {
    setHoveredTooltip(null)
    event.dataTransfer.setData('application/reactflow', nodeType)
    event.dataTransfer.effectAllowed = 'move'
  }

  const handleShowTooltip = (
    element: HTMLElement,
    item: NodeCatalogItem
  ): void => {
    const rect = element.getBoundingClientRect()
    const top = Math.min(Math.max(rect.top, 72), window.innerHeight - 140)
    setHoveredTooltip({
      item,
      top,
      left: rect.right + 12,
    })
  }

  const hoveredSection = hoveredTooltip
    ? TOOLBOX_SECTIONS.find((s) => s.category === hoveredTooltip.item.category)
    : undefined

  return (
    <aside className="w-64 h-full bg-white/5 backdrop-blur-xl border-r border-white/10 p-4 flex flex-col gap-4 z-20 overflow-hidden">
      <div className="flex flex-col gap-1 mb-1">
        <label className="text-xs font-semibold text-white/40 uppercase tracking-wider">
          Workflow Name
        </label>
        <input
          type="text"
          value={workflowName}
          onChange={(e) => onChangeName(e.target.value)}
          className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-[#8A3FFC] focus:bg-white/10 transition-all duration-300"
          placeholder="Workflow Name"
        />
      </div>

      <div className="flex items-center justify-between mb-2 bg-white/5 border border-white/10 rounded-lg px-3 py-2">
        <span className="text-xs font-semibold text-white/70 uppercase tracking-wider">
          Status: {isActive ? 'Active' : 'Paused'}
        </span>
        <label className="relative inline-flex items-center cursor-pointer">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => onChangeActive(e.target.checked)}
            className="sr-only peer"
          />
          <div className="w-9 h-5 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full rtl:peer-checked:after:-translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:start-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-gradient-to-r peer-checked:from-[#8A3FFC] peer-checked:to-[#E02DFF]"></div>
        </label>
      </div>
      <div className="space-y-2 flex-shrink-0">
        <Button
          variant="secondary"
          onClick={onSave}
          className="w-full"
          disabled={isSaving || !isDirty}
        >
          {isSaving ? 'Saving...' : 'Save'}
        </Button>
        <Button onClick={onTest} className="w-full">
          Run Test
        </Button>
        <button
          onClick={() => setIsSettingsOpen(true)}
          className="w-full py-2 text-sm text-white/70 hover:text-white hover:bg-white/10 rounded border border-white/20 transition-colors"
        >
          Global Settings
        </button>
      </div>

      <hr className="my-4 border-white/10 flex-shrink-0" />

      <div className="text-sm font-bold text-white/50 uppercase flex-shrink-0">
        Toolbox
      </div>

      <div className="flex-1 overflow-y-auto pr-1 space-y-4">
        {TOOLBOX_SECTIONS.map((section) => {
          const items = NODE_CATALOG.filter(
            (item) => item.category === section.category
          )
          return (
            <div key={section.category}>
              <div
                className={`text-xs font-semibold ${section.titleColorClass} mb-2`}
              >
                {section.title}
              </div>
              {items.map((item) => (
                <div
                  key={item.type}
                  className={`p-3 bg-white/5 border border-white/10 rounded-xl cursor-grab mb-2 hover:bg-white/10 ${section.hoverBorderClass} transition-all text-white text-sm flex items-center justify-between gap-2`}
                  onDragStart={(event) => onDragStart(event, item.type)}
                  draggable
                >
                  <span className="truncate">{item.label}</span>
                  <button
                    type="button"
                    aria-label={`${item.label} 설명 보기`}
                    title={`${item.label}: ${item.description}`}
                    onClick={(e) => e.stopPropagation()}
                    onMouseEnter={(e) =>
                      handleShowTooltip(e.currentTarget, item)
                    }
                    onMouseLeave={() => setHoveredTooltip(null)}
                    onFocus={(e) => handleShowTooltip(e.currentTarget, item)}
                    onBlur={() => setHoveredTooltip(null)}
                    className="w-4 h-4 rounded-full bg-white/10 text-white/50 hover:text-white hover:bg-white/25 focus:text-white focus:bg-white/25 flex items-center justify-center text-[10px] font-bold flex-shrink-0 transition-colors cursor-help"
                  >
                    ?
                  </button>
                </div>
              ))}
            </div>
          )
        })}
      </div>

      {hoveredTooltip && (
        <div
          role="tooltip"
          style={{ top: hoveredTooltip.top, left: hoveredTooltip.left }}
          className="fixed w-72 p-3.5 rounded-2xl bg-[#0D0E12]/95 backdrop-blur-xl border border-white/15 shadow-2xl pointer-events-none z-50 space-y-1.5"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white">
              {hoveredTooltip.item.label}
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                hoveredSection?.badgeClass ||
                'bg-white/10 text-white/70 border-white/20'
              }`}
            >
              {hoveredTooltip.item.category}
            </span>
          </div>
          <p className="text-xs text-white/80 leading-relaxed">
            {hoveredTooltip.item.description}
          </p>
          <p className="text-[11px] text-white/45 leading-relaxed">
            {hoveredTooltip.item.usageHint}
          </p>
        </div>
      )}

      <GlobalSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />
    </aside>
  )
}
