import { describe, it, expect, beforeEach } from 'vitest'
import { useWorkflowStore } from '../workflowStore'
import {
  conditionOperatorRequiresValue,
  isConditionRuleValueValid,
} from '../../types/workflow'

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
