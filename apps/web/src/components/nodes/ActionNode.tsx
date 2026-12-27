import React from 'react'
import { Handle, Position, type NodeProps } from 'reactflow'
import { BaseNode } from './BaseNode'
import type { AiDecisionActionConfig } from '../../types/workflow'

export const ActionNode: React.FC<NodeProps> = ({
  id,
  type,
  data,
  selected,
}) => {
  const aiDecisionConfig =
    type === 'action-ai-decision'
      ? (data.config as AiDecisionActionConfig)
      : undefined
  const questions = aiDecisionConfig?.questions || []
  const varNames = questions.map((q) => q.variableName?.trim()).filter(Boolean)

  return (
    <BaseNode
      id={id}
      nodeType={type}
      label={data.label}
      isValid={data.isValid}
      selected={selected}
      description={data.config?.description}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="w-3 h-3 bg-gray-400"
      />
      {aiDecisionConfig ? (
        <div className="mt-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#00F5A0]/15 text-[#00F5A0] border border-[#00F5A0]/25 font-medium">
              {questions.length} Questions
            </span>
            {aiDecisionConfig.model && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/75 truncate max-w-[110px]">
                {aiDecisionConfig.model}
              </span>
            )}
          </div>
          {varNames.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {varNames.slice(0, 3).map((name) => (
                <span
                  key={name}
                  className="text-[9px] px-1 py-0.5 rounded bg-[#8A3FFC]/20 text-white/80 font-mono"
                >
                  {`{{${name}}}`}
                </span>
              ))}
              {varNames.length > 3 && (
                <span className="text-[9px] text-white/50">
                  +{varNames.length - 3}
                </span>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="text-xs text-gray-500 mt-1">
          {data.subLabel || 'Action'}
        </div>
      )}
      <Handle
        type="source"
        position={Position.Bottom}
        className="w-3 h-3 bg-blue-500"
      />
    </BaseNode>
  )
}
