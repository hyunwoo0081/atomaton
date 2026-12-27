// apps/web/src/types/workflow.ts

import type { Node, Edge } from 'reactflow'

// --- Global Settings ---
export interface GlobalSettings {
  enableFailureAlert: boolean
  failureWebhookUrl: string
}

// --- Condition Rule ---
export const VALUE_LESS_CONDITION_OPERATORS = ['isEmpty', 'isNotEmpty'] as const

/** Returns whether the given condition operator requires a comparison value. */
export function conditionOperatorRequiresValue(operator: string): boolean {
  return !(VALUE_LESS_CONDITION_OPERATORS as readonly string[]).includes(
    operator
  )
}

/** Validates that a condition rule has a comparison value when its operator requires one. */
export function isConditionRuleValueValid(rule: ConditionRule): boolean {
  return !conditionOperatorRequiresValue(rule.operator) || Boolean(rule.value)
}

export interface ConditionRule {
  field: string
  operator: string
  value?: string
}

// --- Node Config Interfaces ---

export interface BaseNodeConfig {
  nodeId?: string
  description?: string
}

export interface TriggerNodeConfig extends BaseNodeConfig {
  accountId?: string
  mailbox?: string
  interval?: number
  rules?: ConditionRule[]
  samplePayload?: string
}

export interface TriggerSamplePreset {
  id: string
  label: string
  buildPayload: () => Record<string, unknown>
}

export const EMAIL_SAMPLE_PRESETS: TriggerSamplePreset[] = [
  {
    id: 'email-default',
    label: '기본 이메일',
    buildPayload: () => ({
      subject: 'Test Email Subject',
      from: 'test@example.com',
      date: new Date().toISOString(),
      body: 'This is a test email body.',
      messageId: '<sample-msg-001@mail.naver.com>',
      source: 'NAVER_IMAP',
    }),
  },
  {
    id: 'email-payment',
    label: '결제/청구서 알림',
    buildPayload: () => ({
      subject: '[결제 완료] 25,000원 자동결제 안내',
      from: 'billing@service.com',
      date: new Date().toISOString(),
      body: '고객님, 25,000원이 정상 결제되었습니다. 주문번호: ORD-20260101',
      messageId: '<billing-msg-001@service.com>',
      source: 'NAVER_IMAP',
    }),
  },
  {
    id: 'email-inquiry',
    label: '문의 접수',
    buildPayload: () => ({
      subject: '[고객문의] API 연동 관련 질문드립니다',
      from: 'customer@company.co.kr',
      date: new Date().toISOString(),
      body: '안녕하세요, 웹훅 연동 테스트 중 문의사항이 있어 연락드립니다.',
      messageId: '<inquiry-msg-001@company.co.kr>',
      source: 'NAVER_IMAP',
    }),
  },
]

export const WEBHOOK_SAMPLE_PRESETS: TriggerSamplePreset[] = [
  {
    id: 'webhook-default',
    label: '기본 웹훅',
    buildPayload: () => ({
      event: 'test_webhook_event',
      timestamp: new Date().toISOString(),
      payload: {
        id: 'test-123',
        status: 'success',
        message: 'Hello from test webhook',
      },
    }),
  },
  {
    id: 'webhook-payment',
    label: '결제 이벤트',
    buildPayload: () => ({
      event: 'payment.completed',
      timestamp: new Date().toISOString(),
      subject: 'Payment Received',
      amount: 25000,
      status: 'success',
      orderId: 'ORD-20260101',
    }),
  },
  {
    id: 'webhook-gmail',
    label: 'Gmail 동기화',
    buildPayload: () => ({
      subject: '[Gmail] 새 메일이 도착했습니다',
      from: 'sender@gmail.com',
      date: new Date().toISOString(),
      body: 'Google Apps Script Gmail Sync 샘플 본문입니다.',
    }),
  },
]

/**
 * Returns built-in sample payload presets for the given trigger node type.
 */
export const getTriggerSamplePresets = (
  nodeType?: string
): TriggerSamplePreset[] => {
  if (nodeType === 'trigger-webhook') {
    return WEBHOOK_SAMPLE_PRESETS
  }
  return EMAIL_SAMPLE_PRESETS
}

export interface WebhookTriggerNodeConfig extends BaseNodeConfig {
  webhookUrl?: string
  webhookToken?: string
  apiKey?: string
  samplePayload?: string
  allowedIps?: string[]
  allowedOrigins?: string[]
}

export interface DiscordActionConfig extends BaseNodeConfig {
  webhookUrl?: string
  content?: string
  username?: string
}

export interface NotionActionConfig extends BaseNodeConfig {
  accountId?: string
  databaseId?: string
  properties?: string | Record<string, unknown>
}

export interface ConditionNodeConfig extends BaseNodeConfig {
  logicType?: 'AND' | 'OR'
  conditions?: ConditionRule[]
}

export interface HttpResponseMapping {
  sourcePath: string
  targetVariable: string
}

export interface HttpActionConfig extends BaseNodeConfig {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  url?: string
  headers?: Record<string, string>
  body?: string
  outputVariable?: string
  statusVariable?: string
  responseMapping?: HttpResponseMapping[]
  sampleResponse?: string
}

export interface RegexReplaceRule {
  pattern: string
  replacement: string
  flags?: string
}

export interface RegexReplaceActionConfig extends BaseNodeConfig {
  inputText?: string
  rules?: RegexReplaceRule[]
  outputVariable?: string
}

export interface GoogleBridgeActionConfig extends BaseNodeConfig {
  webAppUrl?: string
  action?: string
  payload?: string | Record<string, unknown>
}

export interface UrlDecodeActionConfig extends BaseNodeConfig {
  inputText?: string
  outputVariable?: string
}

export interface AiGenerateActionConfig extends BaseNodeConfig {
  accountId?: string
  baseUrl?: string
  apiKey?: string
  model?: string
  systemPrompt?: string
  prompt?: string
  temperature?: number
  responseFormat?: 'text' | 'json'
  outputVariable?: string
  customHeaders?: Record<string, string>
}

export type AiDecisionType = 'predicate' | 'choice' | 'score'

export type AiDecisionApiProtocol =
  | 'auto'
  | 'openai-decisions'
  | 'gemini-decisions'
  | 'typesafe-systemone'
  | 'openrouter-decisions'
  | 'perplexity-decisions'
  | 'chat-completions'

export interface AiChoiceOption {
  value: string
  description?: string
}

export type AiScoreOperator = 'gte' | 'gt' | 'lte' | 'lt'

export interface AiConditionConfig extends BaseNodeConfig {
  accountId?: string
  baseUrl?: string
  apiKey?: string
  model?: string
  apiProtocol?: AiDecisionApiProtocol
  systemPrompt?: string
  inputText?: string
  criteria?: string
  reasoningVariable?: string
  outputVariable?: string
  decisionType?: AiDecisionType
  threshold?: number
  choices?: AiChoiceOption[]
  passChoices?: string[]
  choiceRoutingMode?: 'branch' | 'binary'
  scoreLevels?: string[]
  scoreOperator?: AiScoreOperator
  customHeaders?: Record<string, string>
}

/** Returns deduplicated choice handle IDs for multi-branch AI Decision choice nodes. */
export function getConditionAiChoiceHandles(
  config?: AiConditionConfig
): string[] {
  if (
    !config ||
    config.decisionType !== 'choice' ||
    config.choiceRoutingMode === 'binary'
  ) {
    return []
  }
  const seen = new Set<string>()
  const handles: string[] = []
  for (const item of config.choices || []) {
    const val = item?.value?.trim()
    if (!val || seen.has(val)) continue
    seen.add(val)
    handles.push(val)
  }
  return handles.length >= 2 ? handles : []
}

/** Returns missing field descriptions for an AI Condition / Decision node. */
export function getAiConditionMissingFields(
  config?: AiConditionConfig
): string[] {
  if (!config) return ['Configuration']
  const missing: string[] = []
  if (!config.inputText?.trim()) missing.push('Input Text')
  if (!config.criteria?.trim()) missing.push('Evaluation Criteria')

  if (config.decisionType === 'choice') {
    const validChoices = new Set(
      (config.choices || []).map((c) => c?.value?.trim()).filter(Boolean)
    )
    if (validChoices.size < 2) {
      missing.push('At least 2 Choice options')
    }
  } else if (config.decisionType === 'score') {
    const validLevels = (config.scoreLevels || [])
      .map((lvl) => lvl.trim())
      .filter(Boolean)
    if (validLevels.length < 2) {
      missing.push('At least 2 Score rubric levels')
    }
    if (config.threshold !== undefined && !Number.isFinite(config.threshold)) {
      missing.push('Valid Score threshold')
    }
  } else if (config.decisionType === 'predicate') {
    if (
      config.threshold !== undefined &&
      (!Number.isFinite(config.threshold) ||
        config.threshold < 0 ||
        config.threshold > 1)
    ) {
      missing.push('Predicate threshold between 0 and 1')
    }
  }

  return missing
}

/** Returns whether an AI Condition / Decision node configuration is valid. */
export function isAiConditionConfigValid(config?: AiConditionConfig): boolean {
  return getAiConditionMissingFields(config).length === 0
}

export interface AiDecisionQuestionItem {
  id: string
  variableName: string
  decisionType: AiDecisionType
  criteria: string
  threshold?: number
  choices?: AiChoiceOption[]
  scoreLevels?: string[]
}

export interface AiDecisionActionConfig extends BaseNodeConfig {
  accountId?: string
  baseUrl?: string
  apiKey?: string
  model?: string
  apiProtocol?: AiDecisionApiProtocol
  systemPrompt?: string
  inputText?: string
  questions?: AiDecisionQuestionItem[]
  customHeaders?: Record<string, string>
}

/** Returns missing or invalid field descriptions for a multi-question AI Decision action node. */
export function getAiDecisionActionMissingFields(
  config?: AiDecisionActionConfig
): string[] {
  if (!config) return ['Configuration']
  const missing: string[] = []
  if (!config.inputText?.trim()) missing.push('Input Text')

  const questions = config.questions || []
  if (questions.length === 0) {
    missing.push('At least 1 Decision question')
    return missing
  }

  const seenVars = new Set<string>()
  questions.forEach((q, idx) => {
    const label = q.variableName?.trim() || `Question #${idx + 1}`
    if (!q.variableName?.trim()) {
      missing.push(`Question #${idx + 1} Variable Name`)
    } else if (seenVars.has(q.variableName.trim())) {
      missing.push(`Unique Variable Name (${q.variableName.trim()})`)
    } else {
      seenVars.add(q.variableName.trim())
    }

    if (!q.criteria?.trim()) {
      missing.push(`${label} Criteria`)
    }
    if (q.decisionType === 'choice') {
      const validChoices = new Set(
        (q.choices || []).map((c) => c?.value?.trim()).filter(Boolean)
      )
      if (validChoices.size < 2) {
        missing.push(`${label} (at least 2 Choice options)`)
      }
    } else if (q.decisionType === 'score') {
      const validLevels = (q.scoreLevels || [])
        .map((lvl) => lvl.trim())
        .filter(Boolean)
      if (validLevels.length < 2) {
        missing.push(`${label} (at least 2 Score levels)`)
      }
    } else if (q.decisionType === 'predicate') {
      if (
        q.threshold !== undefined &&
        (!Number.isFinite(q.threshold) || q.threshold < 0 || q.threshold > 1)
      ) {
        missing.push(`${label} Threshold (0~1)`)
      }
    }
  })

  return missing
}

/** Returns whether a multi-question AI Decision action node configuration is valid. */
export function isAiDecisionActionConfigValid(
  config?: AiDecisionActionConfig
): boolean {
  return getAiDecisionActionMissingFields(config).length === 0
}

export type ActionConfig =
  | DiscordActionConfig
  | NotionActionConfig
  | ConditionNodeConfig
  | HttpActionConfig
  | RegexReplaceActionConfig
  | GoogleBridgeActionConfig
  | UrlDecodeActionConfig
  | AiGenerateActionConfig
  | AiConditionConfig
  | AiDecisionActionConfig

export type NodeConfig =
  | TriggerNodeConfig
  | WebhookTriggerNodeConfig
  | DiscordActionConfig
  | NotionActionConfig
  | ConditionNodeConfig
  | HttpActionConfig
  | RegexReplaceActionConfig
  | GoogleBridgeActionConfig
  | UrlDecodeActionConfig
  | AiGenerateActionConfig
  | AiConditionConfig
  | AiDecisionActionConfig

// --- Custom Node Data for React Flow ---
export interface CustomNodeData {
  label: string
  config: NodeConfig
  isValid: boolean
  originalData?: Record<string, unknown>
}

// --- Test & Log Interfaces ---
export interface LogEntry {
  workflowId: string
  triggerId?: string
  actionId?: string
  status: 'SUCCESS' | 'FAILURE' | 'SKIPPED' | 'ENQUEUED'
  message: string
  context?: Record<string, unknown>
  executionId?: string
  remarks?: string | null
  created_at?: string
}

export interface TestResult {
  status?: string
  logs?: LogEntry[]
  error?: string
}

export interface SingleNodeTestResponse {
  status: 'SUCCESS' | 'FAILURE'
  message?: string
  result?: {
    success: boolean
    message: string
    data?: Record<string, unknown>
    extractedVariables?: Record<string, unknown>
  }
}

// --- Account Interfaces ---
export type AccountType = 'NAVER_IMAP' | 'NOTION' | 'AI_API'

export interface AiProviderPreset {
  id: string
  label: string
  baseUrl: string
  defaultModel: string
  requiresKey: boolean
}

export const AI_PROVIDER_PRESETS: AiProviderPreset[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresKey: true,
  },
  {
    id: 'gemini',
    label: 'Google Gemini (OpenAI Compat)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    requiresKey: true,
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    defaultModel: 'llama-3.3-70b-versatile',
    requiresKey: true,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
    requiresKey: true,
  },
  {
    id: 'openai-decisions',
    label: 'OpenAI Decisions (gpt-6-luna)',
    baseUrl: 'https://api.openai.com/v1/decisions',
    defaultModel: 'gpt-6-luna',
    requiresKey: true,
  },
  {
    id: 'gemini-decisions',
    label: 'Google Gemini Decisions',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/decisions',
    defaultModel: 'gemini-decision-2',
    requiresKey: true,
  },
  {
    id: 'typesafe-jev',
    label: 'TypeSafe AI (Jev / System One)',
    baseUrl: 'https://api.typesafe.ai/v1/systemone',
    defaultModel: 'jev-latest',
    requiresKey: true,
  },
  {
    id: 'openrouter-decisions',
    label: 'OpenRouter Decisions',
    baseUrl: 'https://openrouter.ai/api/v1/decisions',
    defaultModel: 'typesafe/jev-1.14',
    requiresKey: true,
  },
  {
    id: 'perplexity-decisions',
    label: 'Perplexity Decisions (pplx-decider)',
    baseUrl: 'https://api.perplexity.ai/v1/decisions',
    defaultModel: 'pplx-decider',
    requiresKey: true,
  },
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'llama3.2',
    requiresKey: false,
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible Endpoint',
    baseUrl: '',
    defaultModel: '',
    requiresKey: false,
  },
]

export interface NaverImapAccountConfig {
  username: string
  password?: string
  host?: string
  port?: number
}

export interface NotionAccountConfig {
  token?: string
}

export interface AiApiAccountConfig {
  provider?: string
  baseUrl: string
  apiKey?: string
  defaultModel?: string
}

export type AccountPayloadConfig =
  | NaverImapAccountConfig
  | NotionAccountConfig
  | AiApiAccountConfig

export interface AccountResponse {
  id: string
  userId: string
  type: AccountType
  name: string
  credentials: {
    name?: string
    username?: string
    host?: string
    port?: number
    hasPassword?: boolean
    hasToken?: boolean
    provider?: string
    baseUrl?: string
    defaultModel?: string
    hasApiKey?: boolean
  }
  created_at: string
  updated_at: string
}

// --- Workflow Data for Backend ---
export interface WorkflowBackendData {
  id: string
  name: string
  is_active: boolean
  userId: string
  trigger?: {
    id: string
    type: string
    config: NodeConfig
  } | null
  triggers?: {
    id: string
    nodeId?: string
    webhookToken?: string
    type: string
    config: NodeConfig
  }[]
  actions: {
    id: string
    type: string
    config: NodeConfig
    order: number
  }[]
  ui_config?: { nodes: Node<CustomNodeData>[]; edges: Edge[] } | null
  settings?: GlobalSettings | null
  created_at: string
  updated_at: string
}
