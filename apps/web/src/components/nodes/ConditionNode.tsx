import React, { useEffect } from 'react'
import {
  Handle,
  Position,
  useUpdateNodeInternals,
  type NodeProps,
} from 'reactflow'
import { BaseNode } from './BaseNode'
import {
  getConditionAiChoiceHandles,
  type AiConditionConfig,
} from '../../types/workflow'

export const ConditionNode: React.FC<NodeProps> = ({
  id,
  type,
  data,
  selected,
}) => {
  const updateNodeInternals = useUpdateNodeInternals()
  const aiConfig =
    type === 'condition-ai' ? (data.config as AiConditionConfig) : undefined
  const choiceHandles = getConditionAiChoiceHandles(aiConfig)
  const handlesSignature = choiceHandles.join('|')

  useEffect(() => {
    updateNodeInternals(id)
  }, [id, handlesSignature, updateNodeInternals])

  const decisionBadge = (() => {
    if (!aiConfig) return null
    const mode = aiConfig.decisionType
    const modelTag = aiConfig.model?.trim()
    if (!mode && !modelTag) return null

    const modeLabel =
      mode === 'predicate'
        ? `Predicate (≥${aiConfig.threshold ?? 0.5})`
        : mode === 'choice'
          ? choiceHandles.length > 0
            ? `Choice (${choiceHandles.length})`
            : 'Choice (Binary)'
          : mode === 'score'
            ? `Score (${aiConfig.scoreOperator || 'gte'} ${aiConfig.threshold ?? 1})`
            : 'LLM Boolean'

    return (
      <div className="mb-1.5 flex flex-wrap items-center gap-1">
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#00F5A0]/15 text-[#00F5A0] border border-[#00F5A0]/25 font-medium">
          {modeLabel}
        </span>
        {modelTag && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/75 truncate max-w-[110px]">
            {modelTag}
          </span>
        )}
      </div>
    )
  })()

  return (
    <BaseNode
      id={id}
      nodeType={type}
      label={data.label || 'Condition'}
      isValid={data.isValid}
      selected={selected}
      description={data.config?.description}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="w-3 h-3 bg-gray-400"
      />

      {decisionBadge}

      {choiceHandles.length > 0 ? (
        <>
          <div className="flex flex-wrap justify-around gap-1.5 mt-2 text-[10px] font-bold">
            {choiceHandles.map((choice) => (
              <span
                key={choice}
                className="px-1.5 py-0.5 rounded bg-[#00F5A0]/15 text-[#00F5A0] truncate max-w-[72px]"
                title={choice}
              >
                {choice}
              </span>
            ))}
          </div>
          {choiceHandles.map((choice, idx) => (
            <Handle
              key={choice}
              type="source"
              position={Position.Bottom}
              id={choice}
              className="w-3 h-3 bg-[#00F5A0]"
              style={{
                left: `${((idx + 1) / (choiceHandles.length + 1)) * 100}%`,
              }}
            />
          ))}
        </>
      ) : (
        <>
          <div className="flex justify-between mt-2 text-xs font-bold">
            <div className="text-green-600">True</div>
            <div className="text-red-600">False</div>
          </div>

          {/* True Handle */}
          <Handle
            type="source"
            position={Position.Bottom}
            id="true"
            className="w-3 h-3 bg-green-500 !left-[30%]"
          />

          {/* False Handle */}
          <Handle
            type="source"
            position={Position.Bottom}
            id="false"
            className="w-3 h-3 bg-red-500 !left-[70%]"
          />
        </>
      )}
    </BaseNode>
  )
}
