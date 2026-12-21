import { describe, it, expect } from 'vitest'
import { NODE_CATALOG } from '../nodeCatalog'

describe('NODE_CATALOG', () => {
  it('includes all supported Trigger, Logic (including AI Condition), and Action (including AI Generation) blocks without duplicates', () => {
    const types = NODE_CATALOG.map((item) => item.type)
    expect(new Set(types).size).toBe(types.length)

    expect(types).toEqual([
      'trigger',
      'trigger-webhook',
      'condition',
      'condition-ai',
      'action',
      'action-ai',
      'action-notion',
      'action-http',
      'action-regex-replace',
      'action-google-bridge',
      'action-url-decode',
    ])
  })

  it('assigns non-empty labels, descriptions, and valid categories to every block', () => {
    for (const item of NODE_CATALOG) {
      expect(item.label.trim().length).toBeGreaterThan(0)
      expect(item.description.trim().length).toBeGreaterThan(0)
      expect(['Trigger', 'Logic', 'Action']).toContain(item.category)
    }
  })
})
