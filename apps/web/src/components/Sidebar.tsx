import React, { useState } from 'react'
import { Button } from '@atomaton/ui'
import { GlobalSettingsModal } from './GlobalSettingsModal'
import { BlockInfoBadge } from './BlockInfoBadge'
import { NODE_CATALOG, type NodeCategory } from '../constants/nodeCatalog'

const TOOLBOX_SECTIONS: Array<{
  category: NodeCategory
  title: string
  titleColorClass: string
  hoverBorderClass: string
}> = [
  {
    category: 'Trigger',
    title: 'Triggers',
    titleColorClass: 'text-[#8A3FFC]',
    hoverBorderClass: 'hover:border-[#8A3FFC]/50',
  },
  {
    category: 'Logic',
    title: 'Logic',
    titleColorClass: 'text-[#E02DFF]',
    hoverBorderClass: 'hover:border-[#E02DFF]/50',
  },
  {
    category: 'Action',
    title: 'Actions',
    titleColorClass: 'text-[#00F5A0]',
    hoverBorderClass: 'hover:border-[#00F5A0]/50',
  },
]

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

  const onDragStart = (event: React.DragEvent, nodeType: string) => {
    event.dataTransfer.setData('application/reactflow', nodeType)
    event.dataTransfer.effectAllowed = 'move'
  }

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
                  <BlockInfoBadge item={item} placement="right" />
                </div>
              ))}
            </div>
          )
        })}
      </div>

      <GlobalSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />
    </aside>
  )
}
