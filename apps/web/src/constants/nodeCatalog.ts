export type NodeCategory = 'Trigger' | 'Logic' | 'Action'

export interface NodeCatalogItem {
  type: string
  label: string
  description: string
  category: NodeCategory
}

/**
 * Single source of truth for workflow node blocks shown in both the Editor Sidebar
 * toolbox and the Node Selection Modal.
 */
export const NODE_CATALOG: NodeCatalogItem[] = [
  {
    type: 'trigger',
    label: 'IMAP Email',
    description: 'Trigger when an email is received.',
    category: 'Trigger',
  },
  {
    type: 'trigger-webhook',
    label: 'Incoming Webhook',
    description: 'Trigger via HTTP request.',
    category: 'Trigger',
  },
  {
    type: 'condition',
    label: 'Condition (If/Else)',
    description: 'Branch flow based on rules.',
    category: 'Logic',
  },
  {
    type: 'condition-ai',
    label: 'AI Condition (LLM)',
    description: 'Branch flow (True/False) based on intelligent AI evaluation.',
    category: 'Logic',
  },
  {
    type: 'action',
    label: 'Discord Webhook',
    description: 'Send a message to Discord.',
    category: 'Action',
  },
  {
    type: 'action-ai',
    label: 'AI Generation (LLM)',
    description:
      'Generate, summarize, or extract text with AI (OpenAI / AGY API).',
    category: 'Action',
  },
  {
    type: 'action-notion',
    label: 'Notion Page',
    description: 'Create a page in Notion.',
    category: 'Action',
  },
  {
    type: 'action-http',
    label: 'HTTP Request',
    description: 'Generic HTTP API request.',
    category: 'Action',
  },
  {
    type: 'action-regex-replace',
    label: 'Regex Replace',
    description: 'Clean or format text via regular expressions.',
    category: 'Action',
  },
  {
    type: 'action-google-bridge',
    label: 'Google Bridge',
    description: 'Interact with Google Apps Script Webhook.',
    category: 'Action',
  },
  {
    type: 'action-url-decode',
    label: 'URL Decode',
    description: 'Find and decode URL-encoded links in text.',
    category: 'Action',
  },
]
