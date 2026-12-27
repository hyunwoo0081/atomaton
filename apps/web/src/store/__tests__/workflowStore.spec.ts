import { describe, it, expect, beforeEach } from 'vitest'
import { useWorkflowStore } from '../workflowStore'
import {
  conditionOperatorRequiresValue,
  getConditionAiChoiceHandles,
  isConditionRuleValueValid,
} from '../../types/workflow'
import {
  DECISION_MODEL_PRESETS,
  findDecisionModelPreset,
} from '../../constants/decisionModels'

describe('Condition validation', () => {
  beforeEach(() => {
    useWorkflowStore.setState({ nodes: [], edges: [], isValid: false })
  })

  it('recognizes isEmpty and isNotEmpty as valueless operators', () => {
    expect(conditionOperatorRequiresValue('isEmpty')).toBe(false)
    expect(conditionOperatorRequiresValue('isNotEmpty')).toBe(false)
    expect(conditionOperatorRequiresValue('equals')).toBe(true)
    expect(conditionOperatorRequiresValue('contains')).toBe(true)

    expect(
      isConditionRuleValueValid({
        field: 'subject',
        operator: 'isEmpty',
        value: '',
      })
    ).toBe(true)
    expect(
      isConditionRuleValueValid({
        field: 'subject',
        operator: 'isNotEmpty',
      })
    ).toBe(true)
    expect(
      isConditionRuleValueValid({
        field: 'subject',
        operator: 'equals',
        value: '',
      })
    ).toBe(false)
    expect(
      isConditionRuleValueValid({
        field: 'subject',
        operator: 'equals',
        value: 'Payment',
      })
    ).toBe(true)
  })

  it('marks condition nodes with isEmpty / isNotEmpty valid without a value', () => {
    useWorkflowStore.getState().setNodes([
      {
        id: 'cond-1',
        type: 'condition',
        position: { x: 0, y: 0 },
        data: {
          label: 'Condition',
          isValid: false,
          config: {
            logicType: 'AND',
            conditions: [
              { field: 'trigger.subject', operator: 'isEmpty', value: '' },
              { field: 'trigger.body', operator: 'isNotEmpty', value: '' },
            ],
          },
        },
      },
    ])

    const state = useWorkflowStore.getState()
    expect(state.isValid).toBe(true)
    expect(state.nodes[0].data.isValid).toBe(true)
  })

  it('keeps condition nodes invalid when a value-requiring rule has an empty value', () => {
    useWorkflowStore.getState().setNodes([
      {
        id: 'cond-2',
        type: 'condition',
        position: { x: 0, y: 0 },
        data: {
          label: 'Condition',
          isValid: true,
          config: {
            logicType: 'AND',
            conditions: [
              { field: 'trigger.subject', operator: 'isEmpty', value: '' },
              { field: 'trigger.from', operator: 'contains', value: '' },
            ],
          },
        },
      },
    ])

    const state = useWorkflowStore.getState()
    expect(state.isValid).toBe(false)
    expect(state.nodes[0].data.isValid).toBe(false)
  })
})

describe('AI Condition Decision validation & handles', () => {
  beforeEach(() => {
    useWorkflowStore.setState({ nodes: [], edges: [], isValid: false })
  })

  it('exposes curated decision model presets', () => {
    expect(DECISION_MODEL_PRESETS.length).toBeGreaterThanOrEqual(10)
    expect(findDecisionModelPreset('gpt-6-luna')?.protocol).toBe(
      'openai-decisions'
    )
    expect(findDecisionModelPreset('gemini-decision-2')?.protocol).toBe(
      'gemini-decisions'
    )
    expect(findDecisionModelPreset('jev-latest')?.protocol).toBe(
      'typesafe-systemone'
    )
    expect(findDecisionModelPreset('liquid/d1.2')?.protocol).toBe(
      'openrouter-decisions'
    )
  })

  it('validates predicate, choice, and score AI condition nodes', () => {
    useWorkflowStore.getState().setNodes([
      {
        id: 'ai-choice-invalid',
        type: 'condition-ai',
        position: { x: 0, y: 0 },
        data: {
          label: 'Choice',
          isValid: true,
          config: {
            decisionType: 'choice',
            inputText: '{{body}}',
            criteria: 'Route ticket',
            choices: [{ value: 'billing' }],
          },
        },
      },
    ])
    expect(useWorkflowStore.getState().isValid).toBe(false)

    useWorkflowStore.getState().setNodes([
      {
        id: 'ai-choice-valid',
        type: 'condition-ai',
        position: { x: 0, y: 0 },
        data: {
          label: 'Choice',
          isValid: false,
          config: {
            decisionType: 'choice',
            inputText: '{{body}}',
            criteria: 'Route ticket',
            choices: [{ value: 'billing' }, { value: 'technical' }],
          },
        },
      },
      {
        id: 'ai-score-valid',
        type: 'condition-ai',
        position: { x: 100, y: 0 },
        data: {
          label: 'Score',
          isValid: false,
          config: {
            decisionType: 'score',
            inputText: '{{body}}',
            criteria: 'Severity',
            scoreLevels: ['Low', 'High'],
            scoreOperator: 'gte',
            threshold: 1,
          },
        },
      },
    ])
    expect(useWorkflowStore.getState().isValid).toBe(true)
  })

  it('computes multi-branch choice handles and labels edges accordingly', () => {
    const handles = getConditionAiChoiceHandles({
      decisionType: 'choice',
      choices: [
        { value: 'billing' },
        { value: 'technical' },
        { value: 'billing' },
      ],
    })
    expect(handles).toEqual(['billing', 'technical'])
    expect(
      getConditionAiChoiceHandles({
        decisionType: 'choice',
        choiceRoutingMode: 'binary',
        choices: [{ value: 'billing' }, { value: 'technical' }],
      })
    ).toEqual([])

    useWorkflowStore.getState().onConnect({
      source: 'ai-choice-valid',
      sourceHandle: 'billing',
      target: 'action-1',
      targetHandle: null,
    })
    expect(useWorkflowStore.getState().edges[0].label).toBe('billing')
  })

  it('validates multi-question AI Decision action nodes with per-question variable names', () => {
    useWorkflowStore.getState().setNodes([
      {
        id: 'dec-action-dup',
        type: 'action-ai-decision',
        position: { x: 0, y: 0 },
        data: {
          label: 'AI Decision',
          isValid: true,
          config: {
            inputText: '{{body}}',
            questions: [
              {
                id: '1',
                variableName: 'dup_var',
                decisionType: 'predicate',
                criteria: 'q1',
                threshold: 0.5,
              },
              {
                id: '2',
                variableName: 'dup_var',
                decisionType: 'choice',
                criteria: 'q2',
                choices: [{ value: 'a' }, { value: 'b' }],
              },
            ],
          },
        },
      },
    ])
    expect(useWorkflowStore.getState().isValid).toBe(false)

    useWorkflowStore.getState().setNodes([
      {
        id: 'dec-action-ok',
        type: 'action-ai-decision',
        position: { x: 0, y: 0 },
        data: {
          label: 'AI Decision',
          isValid: false,
          config: {
            model: 'gpt-6-luna',
            inputText: '{{body}}',
            questions: [
              {
                id: '1',
                variableName: 'is_urgent',
                decisionType: 'predicate',
                criteria: 'Urgent?',
                threshold: 0.7,
              },
              {
                id: '2',
                variableName: 'department',
                decisionType: 'choice',
                criteria: 'Department?',
                choices: [{ value: 'billing' }, { value: 'tech' }],
              },
              {
                id: '3',
                variableName: 'severity',
                decisionType: 'score',
                criteria: 'Severity?',
                scoreLevels: ['Low', 'High'],
              },
            ],
          },
        },
      },
    ])
    expect(useWorkflowStore.getState().isValid).toBe(true)
  })
})
