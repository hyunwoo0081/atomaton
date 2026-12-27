import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react'
import { useParams } from 'react-router-dom'
import ReactFlow, {
  Background,
  Controls,
  type NodeMouseHandler,
  type NodeTypes,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Node,
  type Edge,
  updateEdge,
} from 'reactflow'
import 'reactflow/dist/style.css'
import { api } from '../utils/api'
import { ConfigPanel } from '../components/ConfigPanel'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useWorkflowStore } from '../store/workflowStore'
import { TriggerNode } from '../components/nodes/TriggerNode'
import { ActionNode } from '../components/nodes/ActionNode'
import { ConditionNode } from '../components/nodes/ConditionNode'
import { NodeSelectionModal } from '../components/NodeSelectionModal'
import { TestRunModal } from '../components/TestRunModal'
import { Sidebar } from '../components/Sidebar'
import { Button } from '@atomaton/ui'
import {
  getAiConditionMissingFields,
  getAiDecisionActionMissingFields,
  isConditionRuleValueValid,
  type WorkflowBackendData,
  type CustomNodeData,
  type NodeConfig,
  type GlobalSettings,
  type TestResult,
  type TriggerNodeConfig,
  type WebhookTriggerNodeConfig,
  type DiscordActionConfig,
  type NotionActionConfig,
  type HttpActionConfig,
  type ConditionNodeConfig,
  type AiConditionConfig,
  type AiDecisionActionConfig,
} from '../types/workflow'

const WorkflowEditorContent: React.FC = () => {
  const { id } = useParams<{ id: string }>()
  const [isTestModalOpen, setIsTestModalOpen] = useState(false)
  const [workflowName, setWorkflowName] = useState('')
  const [isActive, setIsActive] = useState(true)
  const reactFlowWrapper = useRef<HTMLDivElement>(null)
  const reactFlowInstance = useReactFlow()
  const queryClient = useQueryClient()

  const {
    nodes,
    edges,
    onNodesChange,
    onEdgesChange,
    onConnect,
    onConnectStart,
    onConnectEnd,
    onDrop,
    onNodesDelete,
    setNodes,
    setEdges,
    selectedNodeId,
    setSelectedNodeId,
    updateNodeData,
    isModalOpen,
    modalPosition,
    closeModal,
    addNode,
    globalSettings,
    updateGlobalSettings,
    isDirty,
    setIsDirty,
  } = useWorkflowStore()

  const edgeUpdateSuccessful = useRef(true)

  const onEdgeUpdateStart = useCallback(() => {
    edgeUpdateSuccessful.current = false
  }, [])

  const onEdgeUpdate = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      edgeUpdateSuccessful.current = true
      setEdges(updateEdge(oldEdge, newConnection, edges))
      setIsDirty(true)
    },
    [edges, setEdges, setIsDirty]
  )

  const onEdgeUpdateEnd = useCallback(
    (_: MouseEvent | TouchEvent, edge: Edge) => {
      if (!edgeUpdateSuccessful.current) {
        setEdges(edges.filter((e) => e.id !== edge.id))
        setIsDirty(true)
      }
      edgeUpdateSuccessful.current = true
    },
    [edges, setEdges, setIsDirty]
  )

  const nodeTypes: NodeTypes = useMemo(
    () => ({
      trigger: TriggerNode,
      'trigger-webhook': TriggerNode,
      action: ActionNode,
      'action-notion': ActionNode,
      'action-http': ActionNode,
      'action-regex-replace': ActionNode,
      'action-google-bridge': ActionNode,
      'action-url-decode': ActionNode,
      'action-ai': ActionNode,
      'action-ai-decision': ActionNode,
      condition: ConditionNode,
      'condition-ai': ConditionNode,
    }),
    []
  )

  const { data: workflow, isLoading } = useQuery({
    queryKey: ['workflow', id],
    queryFn: () => api.get<WorkflowBackendData>(`/workflows/${id}`),
    enabled: !!id,
  })

  useEffect(() => {
    if (workflow) {
      if (workflow.ui_config) {
        setNodes(workflow.ui_config.nodes)
        setEdges(workflow.ui_config.edges)
      } else {
        setNodes([])
        setEdges([])
      }
      if (workflow.settings) {
        updateGlobalSettings(workflow.settings)
      }
      if (workflow.name) {
        setWorkflowName(workflow.name)
      }
      if (workflow.is_active !== undefined) {
        setIsActive(workflow.is_active)
      }
      setIsDirty(false)
    }
  }, [workflow, setNodes, setEdges, updateGlobalSettings, setIsDirty])
  const onNodeClick: NodeMouseHandler = useCallback(
    (_event, node) => {
      setSelectedNodeId(node.id)
    },
    [setSelectedNodeId]
  )

  const onPaneClick = useCallback(() => {
    setSelectedNodeId(null)
  }, [setSelectedNodeId])

  const isValidConnection = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return false
      if (connection.source === connection.target) return false

      const isDuplicateEdge = edges.some(
        (edge) =>
          edge.source === connection.source &&
          (edge.sourceHandle ?? null) === (connection.sourceHandle ?? null) &&
          edge.target === connection.target &&
          (edge.targetHandle ?? null) === (connection.targetHandle ?? null)
      )
      if (isDuplicateEdge) return false

      // Prevent graph cycles: ensure connection.source is not reachable from connection.target
      const visited = new Set<string>()
      const queue: string[] = [connection.target]
      while (queue.length > 0) {
        const current = queue.shift()!
        if (current === connection.source) return false
        if (visited.has(current)) continue
        visited.add(current)
        for (const edge of edges) {
          if (edge.source === current && !visited.has(edge.target)) {
            queue.push(edge.target)
          }
        }
      }

      return true
    },
    [edges]
  )

  const handleConfigSave = (newConfig: NodeConfig) => {
    if (selectedNodeId) {
      updateNodeData(selectedNodeId, { config: newConfig })
    }
  }

  const saveWorkflowMutation = useMutation({
    mutationFn: (data: {
      name: string
      is_active: boolean
      nodes: Node<CustomNodeData>[]
      edges: Edge[]
      globalSettings: GlobalSettings
    }) => {
      return api.put(`/workflows/${id}`, data)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['workflow', id] })
      setIsDirty(false)
      alert('Workflow saved successfully!')
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : 'Unknown error'
      console.error('Failed to save workflow:', error)
      alert(`Failed to save workflow: ${message}`)
    },
  })

  const handleSaveWorkflow = async () => {
    if (!id) return

    const errors: string[] = []
    let firstInvalidNodeId: string | null = null

    nodes.forEach((node) => {
      const config = node.data.config
      const label = node.data.label || node.type || 'Node'
      let isNodeValid = true
      const missingFields: string[] = []

      if (!config) {
        isNodeValid = false
        missingFields.push('Configuration')
      } else {
        switch (node.type) {
          case 'trigger': {
            if (!(config as TriggerNodeConfig).accountId) {
              isNodeValid = false
              missingFields.push('Account')
            }
            break
          }
          case 'trigger-webhook': {
            const webhookConfig = config as WebhookTriggerNodeConfig
            if (!webhookConfig.apiKey && !webhookConfig.webhookToken) {
              isNodeValid = false
              missingFields.push('API Key / Webhook Token')
            }
            break
          }
          case 'action': {
            const discord = config as DiscordActionConfig
            if (!discord.webhookUrl) missingFields.push('Webhook URL')
            if (!discord.content) missingFields.push('Message Content')
            if (missingFields.length > 0) isNodeValid = false
            break
          }
          case 'action-notion': {
            const notion = config as NotionActionConfig
            if (!notion.accountId) missingFields.push('Account')
            if (!notion.databaseId) missingFields.push('Database ID')
            if (missingFields.length > 0) isNodeValid = false
            break
          }
          case 'action-http': {
            const http = config as HttpActionConfig
            if (!http.url) {
              isNodeValid = false
              missingFields.push('URL')
            }
            break
          }
          case 'condition': {
            const cond = config as ConditionNodeConfig
            if (!cond.conditions || cond.conditions.length === 0) {
              isNodeValid = false
              missingFields.push('At least one condition rule')
            } else if (
              cond.conditions.some((c) => !isConditionRuleValueValid(c))
            ) {
              isNodeValid = false
              missingFields.push('All condition values')
            }
            break
          }
          case 'action-ai-decision': {
            const decMissing = getAiDecisionActionMissingFields(
              config as AiDecisionActionConfig
            )
            if (decMissing.length > 0) {
              isNodeValid = false
              missingFields.push(...decMissing)
            }
            break
          }
          case 'condition-ai': {
            const aiMissing = getAiConditionMissingFields(
              config as AiConditionConfig
            )
            if (aiMissing.length > 0) {
              isNodeValid = false
              missingFields.push(...aiMissing)
            }
            break
          }
          default:
            break
        }
      }

      if (!isNodeValid) {
        if (!firstInvalidNodeId) {
          firstInvalidNodeId = node.id
        }
        const friendlyName =
          node.type === 'trigger'
            ? 'IMAP Email Trigger'
            : node.type === 'trigger-webhook'
              ? 'Incoming Webhook Trigger'
              : node.type === 'action'
                ? 'Discord Webhook Action'
                : node.type === 'action-notion'
                  ? 'Notion Page Action'
                  : node.type === 'action-http'
                    ? 'HTTP Request Action'
                    : node.type === 'condition'
                      ? 'Condition Node'
                      : node.type === 'condition-ai'
                        ? 'AI Condition / Decision Node'
                        : node.type === 'action-ai-decision'
                          ? 'AI Decision (Multi-Question) Action'
                          : label
        errors.push(`• [${friendlyName}] Missing: ${missingFields.join(', ')}`)
      }
    })

    if (errors.length > 0) {
      alert(
        `Cannot save workflow. Please resolve the following validation errors:\n\n${errors.join('\n')}`
      )
      if (firstInvalidNodeId) {
        setSelectedNodeId(firstInvalidNodeId)
      }
      return
    }

    saveWorkflowMutation.mutate({
      name: workflowName,
      is_active: isActive,
      nodes,
      edges,
      globalSettings,
    })
  }

  const handleRunTest = async (
    inputData: Record<string, unknown>,
    startNodeId?: string
  ): Promise<TestResult> => {
    if (!id) throw new Error('Workflow ID is missing for test run.')
    try {
      return api.post<TestResult>(`/workflows/${id}/test`, {
        nodes,
        edges,
        inputData,
        startNodeId,
      })
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Test run failed'
      console.error('Test run failed:', error)
      throw new Error(message)
    }
  }

  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
  }, [])

  const selectedNode = nodes.find((n) => n.id === selectedNodeId)
  const triggerNode = nodes.find((n) => n.type?.startsWith('trigger'))
  const triggerType = triggerNode?.type
  const triggerConfig = triggerNode?.data?.config

  if (isLoading) {
    return (
      <div className="h-full flex overflow-hidden">
        {/* Sidebar Skeleton */}
        <aside className="w-64 h-full bg-white/5 border-r border-white/10 p-4 flex flex-col gap-4 z-20 animate-pulse flex-shrink-0">
          {/* Workflow Name */}
          <div className="flex flex-col gap-2">
            <div className="h-3 w-24 bg-white/10 rounded" />
            <div className="h-9 bg-white/5 border border-white/10 rounded-lg" />
          </div>

          {/* Status Toggle */}
          <div className="h-9 bg-white/5 border border-white/10 rounded-lg" />

          {/* Control Buttons */}
          <div className="space-y-2">
            <div className="h-10 bg-white/10 rounded-3xl" />
            <div className="h-10 bg-white/10 rounded-3xl" />
            <div className="h-9 bg-white/5 border border-white/10 rounded-md" />
          </div>

          <hr className="my-4 border-white/10" />

          {/* Toolbox Title */}
          <div className="h-4 w-16 bg-white/10 rounded" />

          {/* Toolbox Items */}
          <div className="space-y-3">
            <div className="h-11 bg-white/5 border border-white/10 rounded-xl" />
            <div className="h-11 bg-white/5 border border-white/10 rounded-xl" />
            <div className="h-11 bg-white/5 border border-white/10 rounded-xl" />
          </div>
        </aside>

        {/* Canvas Area Skeleton */}
        <div className="flex-1 relative bg-[#0D0E12] overflow-hidden">
          {/* Dotted Grid Background */}
          <div
            className="absolute inset-0 opacity-10 pointer-events-none"
            style={{
              backgroundImage:
                'radial-gradient(circle, #ffffff 1px, transparent 1px)',
              backgroundSize: '16px 16px',
            }}
          />

          {/* Floating Nodes Skeleton */}
          <div className="absolute inset-0 flex items-center justify-center gap-10 md:gap-20">
            {/* Mock Node 1 */}
            <div className="w-52 h-24 bg-white/5 border border-white/10 rounded-2xl p-4 flex flex-col justify-between animate-pulse shadow-xl relative">
              <div>
                <div className="h-3 w-16 bg-white/10 rounded mb-2" />
                <div className="h-4 w-32 bg-white/10 rounded" />
              </div>
              <div className="h-2 w-full bg-white/10 rounded-full" />
              <div className="absolute -right-2 top-1/2 -translate-y-1/2 w-4 h-4 bg-white/20 border-2 border-white/30 rounded-full" />
            </div>

            {/* SVG Connecting Arrow */}
            <svg
              className="w-24 h-8 text-white/10 animate-pulse hidden md:block"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M0 16 h80 m-10 -6 l10 6 l-10 6" />
            </svg>

            {/* Mock Node 2 */}
            <div className="w-52 h-24 bg-white/5 border border-white/10 rounded-2xl p-4 flex flex-col justify-between animate-pulse shadow-xl relative">
              <div className="absolute -left-2 top-1/2 -translate-y-1/2 w-4 h-4 bg-white/20 border-2 border-white/30 rounded-full" />
              <div>
                <div className="h-3 w-16 bg-white/10 rounded mb-2" />
                <div className="h-4 w-32 bg-white/10 rounded" />
              </div>
              <div className="h-2 w-full bg-white/10 rounded-full" />
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="h-full flex">
      <Sidebar
        workflowName={workflowName}
        onChangeName={(newName) => {
          setWorkflowName(newName)
          setIsDirty(true)
        }}
        isActive={isActive}
        onChangeActive={(active) => {
          setIsActive(active)
          setIsDirty(true)
        }}
        onSave={handleSaveWorkflow}
        onTest={() => setIsTestModalOpen(true)}
        isSaving={saveWorkflowMutation.isPending}
        isDirty={isDirty}
      />
      <div className="flex-1 relative" ref={reactFlowWrapper}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectStart={onConnectStart}
          onConnectEnd={onConnectEnd}
          onEdgeUpdate={onEdgeUpdate}
          onEdgeUpdateStart={onEdgeUpdateStart}
          onEdgeUpdateEnd={onEdgeUpdateEnd}
          onNodeClick={onNodeClick}
          onPaneClick={onPaneClick}
          onNodesDelete={onNodesDelete}
          onDrop={(e) => onDrop(e, reactFlowInstance)}
          onDragOver={onDragOver}
          nodeTypes={nodeTypes}
          isValidConnection={isValidConnection}
          deleteKeyCode={['Backspace', 'Delete']}
          fitView
          style={{ background: 'transparent' }}
        >
          <Background
            color="#ffffff"
            gap={16}
            size={1}
            style={{ opacity: 0.1 }}
          />
          <Controls className="bg-white/10 backdrop-blur-md border border-white/10 rounded-lg overflow-hidden" />
        </ReactFlow>

        {nodes.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <div className="bg-white/5 backdrop-blur-xl p-8 rounded-3xl border border-white/10 text-center pointer-events-auto shadow-2xl">
              <h3 className="text-xl font-bold mb-2 text-white">
                Start your workflow
              </h3>
              <p className="text-white/50 mb-6">
                Drag a trigger from the sidebar or click below.
              </p>
              <Button onClick={() => addNode('trigger', { x: 250, y: 250 })}>
                Add Trigger
              </Button>
            </div>
          </div>
        )}
      </div>

      {selectedNode && (
        <ConfigPanel
          nodeId={selectedNode.id}
          nodeType={selectedNode.type || 'default'}
          initialConfig={selectedNode.data.config}
          onSave={handleConfigSave}
          onClose={() => setSelectedNodeId(null)}
          userId={workflow?.userId}
          workflowId={id}
          triggerId={
            workflow?.triggers?.find((t) => t.nodeId === selectedNode.id)?.id ||
            workflow?.trigger?.id
          }
          onSaveWorkflow={handleSaveWorkflow}
          triggerType={triggerType}
          triggerConfig={triggerConfig}
        />
      )}

      <NodeSelectionModal
        isOpen={isModalOpen}
        position={modalPosition}
        onClose={closeModal}
        onSelect={(type) => addNode(type)}
      />

      <TestRunModal
        isOpen={isTestModalOpen}
        nodes={nodes}
        onClose={() => setIsTestModalOpen(false)}
        onRun={handleRunTest}
      />
    </div>
  )
}

export const WorkflowEditor: React.FC = () => {
  return (
    <ReactFlowProvider>
      <WorkflowEditorContent />
    </ReactFlowProvider>
  )
}
