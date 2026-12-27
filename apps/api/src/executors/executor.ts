// apps/api/src/executors/executor.ts
import {
  WorkflowContext,
  WorkflowNode,
  WorkflowEdge,
  UIConfig,
  HttpActionConfig,
  DiscordActionConfig,
  NotionActionConfig,
  ConditionConfig,
  ActionResult,
  LogEntry,
  WorkflowData,
  RegexReplaceActionConfig,
  GoogleBridgeActionConfig,
  UrlDecodeActionConfig,
  AiGenerateActionConfig,
  AiConditionConfig,
  AiDecisionActionConfig,
} from './types'
import {
  applyDecisionAuthHeaders,
  BatchDecisionQuestionInput,
  buildBatchDecisionRequestBody,
  buildDecisionRequestBody,
  detectDecisionProtocol,
  extractBatchAnswersPayload,
  normalizeChoiceOptions,
  normalizeScoreLevels,
  parseDecisionResponse,
  parseKeyedDecisionAnswer,
  resolveDecisionEndpoint,
  resolveEffectiveDecisionType,
} from './decisionModels'
import prisma, { Prisma, decrypt } from '@atomaton/db'
import axios, { AxiosError } from 'axios'
import { Client } from '@notionhq/client'
import { enqueueWithDelay } from './queue'

// --- Utility Functions ---

const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message
  if (axios.isAxiosError(error) && error.response?.data) {
    return typeof error.response.data === 'string'
      ? error.response.data
      : JSON.stringify(error.response.data)
  }
  return String(error)
}

export const applyTemplate = (template: string, data: WorkflowData): string => {
  if (!template) return ''
  return template.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
    const trimmedPath = path.trim()
    const value = resolvePath(data as Record<string, unknown>, trimmedPath)
    if (value === null || value === undefined) {
      return match
    }
    if (typeof value === 'object') {
      try {
        return JSON.stringify(value)
      } catch {
        return match
      }
    }
    return String(value)
  })
}

export const resolveTemplates = (val: unknown, data: WorkflowData): unknown => {
  if (typeof val === 'string') {
    return applyTemplate(val, data)
  }
  if (Array.isArray(val)) {
    return val.map((item) => resolveTemplates(item, data))
  }
  if (val !== null && typeof val === 'object') {
    const res: Record<string, unknown> = {}
    for (const key of Object.keys(val)) {
      res[key] = resolveTemplates((val as Record<string, unknown>)[key], data)
    }
    return res
  }
  return val
}

export const splitDiscordMessage = (
  content: string,
  limit = 2000
): string[] => {
  if (content.length <= limit) return [content]

  const chunks: string[] = []
  let remaining = content

  while (remaining.length > 0) {
    if (remaining.length <= limit) {
      chunks.push(remaining)
      break
    }

    const slice = remaining.substring(0, limit + 1)

    // Delimiter 1: Paragraph boundary '\n\n'
    let splitIdx = slice.lastIndexOf('\n\n')
    if (splitIdx > 0) {
      chunks.push(remaining.substring(0, splitIdx).trim())
      remaining = remaining.substring(splitIdx + 2)
      continue
    }

    // Delimiter 2: Line boundary '\n'
    splitIdx = slice.lastIndexOf('\n')
    if (splitIdx > 0) {
      chunks.push(remaining.substring(0, splitIdx).trim())
      remaining = remaining.substring(splitIdx + 1)
      continue
    }

    // Delimiter 3: Sentence boundary '. ', '? ', '! '
    let sentenceIdx = -1
    for (let i = limit; i > 0; i--) {
      const char = remaining[i]
      const prevChar = remaining[i - 1]
      if (
        (prevChar === '.' || prevChar === '?' || prevChar === '!') &&
        char === ' '
      ) {
        sentenceIdx = i
        break
      }
    }
    if (sentenceIdx > 0) {
      chunks.push(remaining.substring(0, sentenceIdx).trim())
      remaining = remaining.substring(sentenceIdx + 1)
      continue
    }

    // Delimiter 4: Word boundary (space)
    splitIdx = slice.lastIndexOf(' ')
    if (splitIdx > 0) {
      chunks.push(remaining.substring(0, splitIdx).trim())
      remaining = remaining.substring(splitIdx + 1)
      continue
    }

    // Delimiter 5: Hard split
    chunks.push(remaining.substring(0, limit))
    remaining = remaining.substring(limit)
  }

  return chunks.filter((c) => c.length > 0)
}

export const resolvePath = (
  obj: Record<string, unknown> | unknown[],
  path: string
): unknown => {
  if (!path) return undefined
  const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.')

  let current: unknown = obj
  for (const part of parts) {
    if (current === null || current === undefined) return undefined

    if (Array.isArray(current)) {
      const index = parseInt(part, 10)
      current = current[index]
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[part]
    } else {
      return undefined
    }
  }
  return current
}

export const getTemplateData = (context: WorkflowContext): WorkflowData => {
  const triggerData =
    context.data?.trigger &&
    typeof context.data.trigger === 'object' &&
    !Array.isArray(context.data.trigger)
      ? (context.data.trigger as Record<string, unknown>)
      : context.data

  return {
    ...context.data,
    data: context.data,
    trigger: triggerData,
    results: context.results,
  }
}

// --- Action Execution Functions ---

export const executeHttpRequestAction = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as HttpActionConfig
  const {
    method,
    url,
    headers,
    body,
    outputVariable,
    statusVariable,
    responseMapping,
  } = config
  if (!url || !method)
    return { success: false, message: 'HTTP URL or Method missing' }

  const templateData = getTemplateData(context)
  const templatedUrl = applyTemplate(url, templateData)
  const templatedHeaders: Record<string, string> = {}
  if (headers) {
    for (const key in headers) {
      templatedHeaders[key] = applyTemplate(headers[key], templateData)
    }
  }
  let templatedBody: unknown = undefined
  if (body) {
    try {
      const parsed = JSON.parse(body)
      templatedBody = resolveTemplates(parsed, templateData)
    } catch {
      const rawTemplated = applyTemplate(body, templateData)
      try {
        templatedBody = JSON.parse(rawTemplated)
      } catch {
        templatedBody = rawTemplated
      }
    }
  }

  const maxRetries = context.isTestRun ? 1 : 5
  const retryDelays = [1000, 5000, 30000, 120000, 600000]

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      if (attempt > 0)
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelays[attempt - 1])
        )

      const response = await axios({
        method,
        url: templatedUrl,
        headers: templatedHeaders,
        data: templatedBody,
        timeout: 30000,
      })

      if (response.status >= 200 && response.status < 300) {
        let parsedData: unknown = response.data
        if (typeof response.data === 'string') {
          const trimmed = response.data.trim()
          if (
            (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
            (trimmed.startsWith('[') && trimmed.endsWith(']'))
          ) {
            try {
              parsedData = JSON.parse(trimmed)
            } catch {
              parsedData = response.data
            }
          }
        }

        const extractedVariables: WorkflowData = {}
        const outVarName = outputVariable?.trim() || 'http_response'
        const statusVarName = statusVariable?.trim() || 'http_status'
        extractedVariables[outVarName] = parsedData
        extractedVariables[statusVarName] = response.status

        if (responseMapping && Array.isArray(responseMapping)) {
          for (const mapping of responseMapping) {
            const targetVar = mapping.targetVariable?.trim()
            if (!targetVar) continue
            const cleanSourcePath = (mapping.sourcePath || '')
              .trim()
              .replace(/^\$\.?/, '')
            const value =
              cleanSourcePath === ''
                ? parsedData
                : typeof parsedData === 'object' && parsedData !== null
                  ? resolvePath(
                      parsedData as Record<string, unknown> | unknown[],
                      cleanSourcePath
                    )
                  : undefined
            if (value !== undefined) {
              extractedVariables[targetVar] = value
            }
          }
        }

        const resultData: Record<string, unknown> =
          typeof parsedData === 'object' &&
          parsedData !== null &&
          !Array.isArray(parsedData)
            ? (parsedData as Record<string, unknown>)
            : { response: parsedData, status: response.status }

        return {
          success: true,
          message: `HTTP ${method} successful`,
          data: resultData,
          extractedVariables,
        }
      } else {
        throw new Error(`HTTP failed with status: ${response.status}`)
      }
    } catch (error: unknown) {
      const axiosError = error as AxiosError
      const status = axiosError.response?.status
      const isRetryable =
        (status && (status >= 500 || status === 429)) || !axiosError.response

      if (isRetryable && attempt < maxRetries - 1) continue
      return {
        success: false,
        message: `HTTP action failed: ${getErrorMessage(error)}`,
      }
    }
  }
  return { success: false, message: 'HTTP action failed after max retries' }
}

export const executeDiscordAction = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as DiscordActionConfig
  const { webhookUrl, content } = config
  if (!webhookUrl || !content)
    return { success: false, message: 'Discord webhook URL or content missing' }

  const templateData = getTemplateData(context)
  const templatedContent = applyTemplate(content, templateData)
  const chunks = splitDiscordMessage(templatedContent, 2000)
  const results: Record<string, unknown>[] = []

  const maxRetries = context.isTestRun ? 1 : 5

  for (const chunk of chunks) {
    let success = false
    let attemptError: unknown = null

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        if (attempt > 0)
          await new Promise((resolve) => setTimeout(resolve, 1000))
        const response = await axios.post(webhookUrl, {
          content: chunk,
        })
        results.push(response.data as Record<string, unknown>)
        success = true
        break
      } catch (error: unknown) {
        attemptError = error
        const axiosError = error as AxiosError
        const status = axiosError.response?.status
        if (
          ((status && (status >= 500 || status === 429)) ||
            !axiosError.response) &&
          attempt < maxRetries - 1
        )
          continue
        break
      }
    }

    if (!success) {
      return {
        success: false,
        message: `Discord action failed: ${getErrorMessage(attemptError)}`,
      }
    }
  }

  return {
    success: true,
    message:
      chunks.length > 1
        ? `Discord action successful (sent in ${chunks.length} chunks)`
        : 'Discord action successful',
    data: results[0] || {},
  }
}

export const executeNotionAction = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as NotionActionConfig
  const { accountId, databaseId, properties } = config
  if (!accountId || !databaseId || !properties) {
    return {
      success: false,
      message: 'Notion config missing (accountId, databaseId, or properties)',
    }
  }

  try {
    const account = await prisma.account.findUnique({
      where: { id: accountId },
    })
    if (!account) return { success: false, message: 'Notion account not found' }

    const creds = account.credentials as Record<string, string>
    const encryptedToken = creds.token || creds.accessToken
    if (!encryptedToken)
      return {
        success: false,
        message: 'Notion token not found in account credentials',
      }

    // Attempt to decrypt; if it fails (not encrypted), use as is for compatibility
    let token: string
    try {
      token = decrypt(encryptedToken)
    } catch {
      token = encryptedToken
    }

    const notion = new Client({ auth: token })

    // Structural template application (immune to JSON injection)
    const templatedProperties = resolveTemplates(
      properties,
      getTemplateData(context)
    )

    const maxRetries = context.isTestRun ? 1 : 5
    const retryDelays = [1000, 5000, 30000, 120000, 600000]

    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        if (attempt > 0)
          await new Promise((resolve) =>
            setTimeout(resolve, retryDelays[attempt - 1])
          )

        const response = await notion.pages.create({
          parent: { database_id: databaseId },
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          properties: templatedProperties as any,
        })

        return {
          success: true,
          message: 'Notion page created',
          data: response as unknown as Record<string, unknown>,
        }
      } catch (error: unknown) {
        // Notion API error structure: error.status
        const notionError = error as { status?: number }
        const isRetryable =
          (notionError.status &&
            (notionError.status >= 500 || notionError.status === 429)) ||
          !notionError.status

        if (isRetryable && attempt < maxRetries - 1) continue
        return {
          success: false,
          message: `Notion action failed: ${getErrorMessage(error)}`,
        }
      }
    }
  } catch (error: unknown) {
    return {
      success: false,
      message: `Notion action failed: ${getErrorMessage(error)}`,
    }
  }
  return { success: false, message: 'Notion action failed after max retries' }
}

const isEmptyValue = (val: unknown): boolean => {
  if (val === undefined || val === null) return true
  if (Array.isArray(val)) return val.length === 0
  if (typeof val === 'object')
    return Object.keys(val as Record<string, unknown>).length === 0
  return String(val).trim() === ''
}

export const executeCondition = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as ConditionConfig
  const { conditions, logicType = 'AND' } = config
  if (!conditions || !Array.isArray(conditions))
    return { success: false, message: 'Invalid condition configuration' }

  const templateData = getTemplateData(context)

  let result = logicType === 'AND'
  for (const condition of conditions) {
    const { field, operator, value } = condition
    const normalizedField = field
      .trim()
      .replace(/^\{\{\s*/, '')
      .replace(/\s*\}\}$/, '')
    let dataValue = resolvePath(
      context as unknown as Record<string, unknown>,
      normalizedField
    )
    if (dataValue === undefined) {
      dataValue = resolvePath(context.data, normalizedField)
    }
    if (dataValue === undefined) {
      dataValue = resolvePath(templateData, normalizedField)
    }

    const resolvedValue = value ? applyTemplate(value, templateData) : ''
    let conditionMet = false

    switch (operator) {
      case 'equals':
        conditionMet =
          dataValue !== undefined &&
          dataValue !== null &&
          String(dataValue) === resolvedValue
        break
      case 'contains':
        conditionMet =
          dataValue !== undefined &&
          dataValue !== null &&
          String(dataValue).includes(resolvedValue)
        break
      case 'startsWith':
        conditionMet =
          dataValue !== undefined &&
          dataValue !== null &&
          String(dataValue).startsWith(resolvedValue)
        break
      case 'endsWith':
        conditionMet =
          dataValue !== undefined &&
          dataValue !== null &&
          String(dataValue).endsWith(resolvedValue)
        break
      case 'regex':
        if (dataValue !== undefined && dataValue !== null) {
          try {
            const re = new RegExp(resolvedValue)
            conditionMet = re.test(String(dataValue))
          } catch {
            conditionMet = false
          }
        }
        break
      case 'gt': {
        const numData = Number(dataValue)
        const numVal = Number(resolvedValue)
        conditionMet =
          dataValue !== undefined &&
          dataValue !== null &&
          !isNaN(numData) &&
          !isNaN(numVal) &&
          numData > numVal
        break
      }
      case 'gte': {
        const numData = Number(dataValue)
        const numVal = Number(resolvedValue)
        conditionMet =
          dataValue !== undefined &&
          dataValue !== null &&
          !isNaN(numData) &&
          !isNaN(numVal) &&
          numData >= numVal
        break
      }
      case 'lt': {
        const numData = Number(dataValue)
        const numVal = Number(resolvedValue)
        conditionMet =
          dataValue !== undefined &&
          dataValue !== null &&
          !isNaN(numData) &&
          !isNaN(numVal) &&
          numData < numVal
        break
      }
      case 'lte': {
        const numData = Number(dataValue)
        const numVal = Number(resolvedValue)
        conditionMet =
          dataValue !== undefined &&
          dataValue !== null &&
          !isNaN(numData) &&
          !isNaN(numVal) &&
          numData <= numVal
        break
      }
      case 'isEmpty':
        conditionMet = isEmptyValue(dataValue)
        break
      case 'isNotEmpty':
        conditionMet = !isEmptyValue(dataValue)
        break
      default:
        conditionMet = false
        break
    }

    if (logicType === 'AND') {
      if (!conditionMet) {
        result = false
        break
      }
    } else {
      if (conditionMet) {
        result = true
        break
      }
    }
  }
  return {
    success: true,
    message: `Condition evaluated to ${result}`,
    data: { result },
  }
}

export const executeRegexReplaceAction = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as RegexReplaceActionConfig
  const { inputText, rules, outputVariable } = config
  if (!outputVariable) {
    return { success: false, message: 'Output variable name missing' }
  }

  const templateData = getTemplateData(context)
  let currentText = applyTemplate(inputText || '', templateData)

  if (rules && Array.isArray(rules)) {
    for (const rule of rules) {
      const { pattern, replacement, flags = 'g' } = rule
      if (!pattern) continue
      try {
        const re = new RegExp(pattern, flags)
        const resolvedReplacement = applyTemplate(
          replacement || '',
          templateData
        )
        currentText = currentText.replace(re, resolvedReplacement)
      } catch (err: unknown) {
        return {
          success: false,
          message: `Regex execution failed for pattern /${pattern}/: ${getErrorMessage(err)}`,
        }
      }
    }
  }

  return {
    success: true,
    message: 'Regex replace successful',
    data: { result: currentText },
    extractedVariables: {
      [outputVariable]: currentText,
    },
  }
}

export const executeGoogleBridgeAction = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as GoogleBridgeActionConfig
  const { webAppUrl, action, payload } = config
  if (!webAppUrl || !action) {
    return {
      success: false,
      message: 'Google Bridge Web App URL or Action missing',
    }
  }

  const templateData = getTemplateData(context)
  const templatedUrl = applyTemplate(webAppUrl, templateData)
  const templatedAction = applyTemplate(action, templateData)
  const templatedPayload = payload
    ? resolveTemplates(payload, templateData)
    : {}

  const postBody = {
    action: templatedAction,
    payload: templatedPayload,
  }

  const maxRetries = context.isTestRun ? 1 : 5
  const retryDelays = [1000, 5000, 30000, 120000, 600000]

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      if (attempt > 0)
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelays[attempt - 1])
        )

      const response = await axios.post(templatedUrl, postBody, {
        timeout: 30000,
        headers: {
          'Content-Type': 'application/json',
        },
      })

      if (response.status >= 200 && response.status < 300) {
        return {
          success: true,
          message: `Google Bridge successful for action: ${templatedAction}`,
          data: response.data as Record<string, unknown>,
        }
      } else {
        throw new Error(`Google Bridge failed with status: ${response.status}`)
      }
    } catch (error: unknown) {
      const axiosError = error as AxiosError
      const status = axiosError.response?.status
      const isRetryable =
        (status && (status >= 500 || status === 429)) || !axiosError.response

      if (isRetryable && attempt < maxRetries - 1) continue
      return {
        success: false,
        message: `Google Bridge action failed: ${getErrorMessage(error)}`,
      }
    }
  }

  return {
    success: false,
    message: 'Google Bridge action failed after max retries',
  }
}

export const executeUrlDecodeAction = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as UrlDecodeActionConfig
  const { inputText, outputVariable } = config
  if (!outputVariable) {
    return { success: false, message: 'Output variable name missing' }
  }

  const templateData = getTemplateData(context)
  const resolvedText = applyTemplate(inputText || '', templateData)

  const urlRegex = /(https?:\/\/[^\s]+)/g
  const decodedText = resolvedText.replace(urlRegex, (url) => {
    try {
      return decodeURIComponent(url)
    } catch {
      return url
    }
  })

  return {
    success: true,
    message: 'URL decode successful',
    data: { result: decodedText },
    extractedVariables: {
      [outputVariable]: decodedText,
    },
  }
}

interface OpenAiChatCompletionChoice {
  message?: {
    content?: string | null
    role?: string
  }
}

interface OpenAiChatCompletionResponse {
  choices?: OpenAiChatCompletionChoice[]
}

const resolveAiEndpoint = (baseUrl?: string): string => {
  const url = (baseUrl || 'https://api.openai.com/v1').trim()
  if (url.endsWith('/chat/completions')) return url
  return `${url.replace(/\/+$/, '')}/chat/completions`
}

const decryptSecretSafe = (encryptedValue: string): string => {
  try {
    return decrypt(encryptedValue)
  } catch {
    return encryptedValue
  }
}

interface ResolvedAiRuntimeConfig {
  endpoint: string
  baseUrl?: string
  apiKey?: string
  model: string
}

const resolveAiRuntimeConfig = async (
  config: Pick<
    AiGenerateActionConfig,
    'accountId' | 'baseUrl' | 'apiKey' | 'model'
  >,
  templateData: WorkflowData
): Promise<{ runtime?: ResolvedAiRuntimeConfig; error?: string }> => {
  const nodeBaseUrl = config.baseUrl
    ? applyTemplate(config.baseUrl, templateData).trim()
    : ''
  const nodeApiKey = config.apiKey?.trim() || ''
  const nodeModel = config.model?.trim() || ''

  if (config.accountId) {
    const account = await prisma.account.findUnique({
      where: { id: config.accountId },
    })
    if (!account) {
      return { error: 'Selected AI API account not found' }
    }
    if (account.type !== 'AI_API') {
      return { error: 'Selected account is not an AI_API account' }
    }

    const creds = (account.credentials || {}) as Record<string, string>
    const accountBaseUrl = creds.baseUrl?.trim() || ''
    const accountModel = creds.defaultModel?.trim() || ''
    const accountApiKey = creds.apiKey
      ? decryptSecretSafe(creds.apiKey)
      : undefined

    const finalBaseUrl = nodeBaseUrl || accountBaseUrl
    if (!finalBaseUrl) {
      return { error: 'AI API Base URL is missing in account and node config' }
    }

    return {
      runtime: {
        endpoint: resolveAiEndpoint(finalBaseUrl),
        baseUrl: finalBaseUrl,
        apiKey: nodeApiKey || accountApiKey,
        model: nodeModel || accountModel || 'gpt-4o-mini',
      },
    }
  }

  return {
    runtime: {
      endpoint: resolveAiEndpoint(nodeBaseUrl || undefined),
      baseUrl: nodeBaseUrl || undefined,
      apiKey: nodeApiKey || process.env.OPENAI_API_KEY,
      model: nodeModel || 'gpt-4o-mini',
    },
  }
}

export const executeAiGenerateAction = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as AiGenerateActionConfig
  const {
    systemPrompt,
    prompt,
    temperature,
    responseFormat,
    outputVariable,
    customHeaders,
  } = config

  if (!prompt) {
    return { success: false, message: 'AI prompt is missing' }
  }
  if (!outputVariable) {
    return { success: false, message: 'AI outputVariable is missing' }
  }

  const templateData = getTemplateData(context)
  const { runtime, error: runtimeError } = await resolveAiRuntimeConfig(
    config,
    templateData
  )
  if (!runtime) {
    return {
      success: false,
      message: runtimeError || 'AI API configuration error',
    }
  }

  const { endpoint, apiKey: key, model } = runtime
  const resolvedPrompt = applyTemplate(prompt, templateData)

  const messages: Array<{ role: 'system' | 'user'; content: string }> = []
  if (systemPrompt) {
    messages.push({
      role: 'system',
      content: applyTemplate(systemPrompt, templateData),
    })
  }
  messages.push({
    role: 'user',
    content: resolvedPrompt,
  })

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  if (key) {
    headers['Authorization'] = `Bearer ${key}`
  }
  if (customHeaders) {
    for (const [hKey, hVal] of Object.entries(customHeaders)) {
      headers[hKey] = applyTemplate(hVal, templateData)
    }
  }

  const requestBody: Record<string, unknown> = {
    model,
    messages,
    temperature: typeof temperature === 'number' ? temperature : 0.7,
  }
  if (responseFormat === 'json') {
    requestBody.response_format = { type: 'json_object' }
  }

  const maxRetries = context.isTestRun ? 1 : 5
  const retryDelays = [1000, 5000, 30000, 120000, 600000]

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      if (attempt > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelays[attempt - 1])
        )
      }

      const response = await axios.post<OpenAiChatCompletionResponse>(
        endpoint,
        requestBody,
        {
          headers,
          timeout: 60000,
        }
      )

      if (response.status >= 200 && response.status < 300) {
        const rawContent =
          response.data?.choices?.[0]?.message?.content?.trim() ?? ''

        let finalValue: unknown = rawContent
        if (responseFormat === 'json') {
          try {
            finalValue = JSON.parse(rawContent)
          } catch {
            finalValue = rawContent
          }
        }

        return {
          success: true,
          message: 'AI generation successful',
          data: {
            result: finalValue as Record<string, unknown> | string,
            raw: rawContent,
          },
          extractedVariables: {
            [outputVariable]: finalValue,
          },
        }
      } else {
        throw new Error(`AI API request failed with status: ${response.status}`)
      }
    } catch (error: unknown) {
      const axiosError = error as AxiosError
      const status = axiosError.response?.status
      const isRetryable =
        (status && (status >= 500 || status === 429)) || !axiosError.response

      if (isRetryable && attempt < maxRetries - 1) continue
      return {
        success: false,
        message: `AI generation failed: ${getErrorMessage(error)}`,
      }
    }
  }

  return {
    success: false,
    message: 'AI generation failed after max retries',
  }
}

export const executeAiCondition = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as AiConditionConfig
  const {
    systemPrompt,
    inputText,
    criteria,
    reasoningVariable,
    outputVariable,
    apiProtocol,
    customHeaders,
  } = config

  if (!inputText) {
    return { success: false, message: 'AI condition inputText is missing' }
  }
  if (!criteria) {
    return { success: false, message: 'AI condition criteria is missing' }
  }

  const templateData = getTemplateData(context)
  const { runtime, error: runtimeError } = await resolveAiRuntimeConfig(
    config,
    templateData
  )
  if (!runtime) {
    return {
      success: false,
      message: runtimeError || 'AI API configuration error',
    }
  }

  const { baseUrl, apiKey: key, model } = runtime
  const protocol = detectDecisionProtocol(baseUrl, model, apiProtocol)
  const endpoint = resolveDecisionEndpoint(baseUrl, protocol)
  const decisionType = resolveEffectiveDecisionType(
    config.decisionType,
    protocol
  )

  const normalizedChoices = normalizeChoiceOptions(config.choices)
  const normalizedLevels = normalizeScoreLevels(config.scoreLevels)

  if (decisionType === 'choice' && normalizedChoices.length < 2) {
    return {
      success: false,
      message: 'AI Decision choice mode requires at least 2 options',
    }
  }
  if (decisionType === 'score' && normalizedLevels.length < 2) {
    return {
      success: false,
      message: 'AI Decision score mode requires at least 2 rubric levels',
    }
  }

  const resolvedInput = applyTemplate(inputText, templateData)
  const resolvedCriteria = applyTemplate(criteria, templateData)
  const resolvedSystemPrompt = systemPrompt
    ? applyTemplate(systemPrompt, templateData)
    : undefined

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  applyDecisionAuthHeaders(headers, protocol, key)
  if (customHeaders) {
    for (const [hKey, hVal] of Object.entries(customHeaders)) {
      headers[hKey] = applyTemplate(hVal, templateData)
    }
  }

  const requestBody = buildDecisionRequestBody({
    protocol,
    model,
    decisionType,
    resolvedInput,
    resolvedCriteria,
    resolvedSystemPrompt,
    choices: normalizedChoices,
    scoreLevels: normalizedLevels,
  })

  const maxRetries = context.isTestRun ? 1 : 5
  const retryDelays = [1000, 5000, 30000, 120000, 600000]

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      if (attempt > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelays[attempt - 1])
        )
      }

      const response = await axios.post<unknown>(endpoint, requestBody, {
        headers,
        timeout: 60000,
      })

      if (response.status >= 200 && response.status < 300) {
        const evaluated = parseDecisionResponse({
          rawData: response.data,
          protocol,
          model,
          decisionType,
          config,
          choices: normalizedChoices,
          scoreLevels: normalizedLevels,
        })

        if (!evaluated.success) {
          return {
            success: false,
            message: evaluated.message,
          }
        }

        const extractedVariables: WorkflowData = {}
        if (reasoningVariable) {
          extractedVariables[reasoningVariable] = evaluated.reason
        }
        if (outputVariable) {
          extractedVariables[outputVariable] = evaluated.outputValue
        }

        return {
          success: true,
          message: evaluated.message,
          data: {
            result: evaluated.result,
            branchHandle: evaluated.branchHandle,
            decisionType: evaluated.decisionType,
            protocol: evaluated.protocol,
            model: evaluated.model,
            reason: evaluated.reason,
            ...(evaluated.probability !== undefined
              ? { probability: evaluated.probability }
              : {}),
            ...(evaluated.threshold !== undefined
              ? { threshold: evaluated.threshold }
              : {}),
            ...(evaluated.choice !== undefined
              ? { choice: evaluated.choice }
              : {}),
            ...(evaluated.probabilities !== undefined
              ? { probabilities: evaluated.probabilities }
              : {}),
            ...(evaluated.confidence !== undefined
              ? { confidence: evaluated.confidence }
              : {}),
            ...(evaluated.score !== undefined
              ? { score: evaluated.score }
              : {}),
            ...(evaluated.level !== undefined
              ? { level: evaluated.level }
              : {}),
            ...(evaluated.scoreOperator !== undefined
              ? { scoreOperator: evaluated.scoreOperator }
              : {}),
          },
          extractedVariables,
        }
      } else {
        throw new Error(`AI API request failed with status: ${response.status}`)
      }
    } catch (error: unknown) {
      const axiosError = error as AxiosError
      const status = axiosError.response?.status
      const isRetryable =
        (status && (status >= 500 || status === 429)) || !axiosError.response

      if (isRetryable && attempt < maxRetries - 1) continue
      return {
        success: false,
        message: `AI condition failed: ${getErrorMessage(error)}`,
      }
    }
  }

  return {
    success: false,
    message: 'AI condition failed after max retries',
  }
}

export const executeAiDecisionAction = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const config = node.data.config as AiDecisionActionConfig
  const { systemPrompt, inputText, questions, apiProtocol, customHeaders } =
    config

  if (!inputText) {
    return {
      success: false,
      message: 'AI Decision action inputText is missing',
    }
  }
  if (!Array.isArray(questions) || questions.length === 0) {
    return {
      success: false,
      message: 'AI Decision action requires at least 1 question',
    }
  }

  const templateData = getTemplateData(context)
  const { runtime, error: runtimeError } = await resolveAiRuntimeConfig(
    config,
    templateData
  )
  if (!runtime) {
    return {
      success: false,
      message: runtimeError || 'AI API configuration error',
    }
  }

  const { baseUrl, apiKey: key, model } = runtime
  const protocol = detectDecisionProtocol(baseUrl, model, apiProtocol)
  const endpoint = resolveDecisionEndpoint(baseUrl, protocol)

  const seenVarNames = new Set<string>()
  const preparedQuestions: Array<{
    key: string
    variableName: string
    decisionType: 'predicate' | 'choice' | 'score'
    threshold?: number
    choices: ReturnType<typeof normalizeChoiceOptions>
    scoreLevels: ReturnType<typeof normalizeScoreLevels>
    batchItem: BatchDecisionQuestionInput
  }> = []

  for (let i = 0; i < questions.length; i++) {
    const q = questions[i]
    const varName = q.variableName?.trim() || ''
    const criteriaText = q.criteria?.trim() || ''
    if (!varName) {
      return {
        success: false,
        message: `AI Decision question #${i + 1} variableName is missing`,
      }
    }
    if (seenVarNames.has(varName)) {
      return {
        success: false,
        message: `Duplicate variableName "${varName}" in AI Decision questions`,
      }
    }
    seenVarNames.add(varName)

    if (!criteriaText) {
      return {
        success: false,
        message: `AI Decision question "${varName}" criteria is missing`,
      }
    }

    const qChoices = normalizeChoiceOptions(q.choices)
    const qLevels = normalizeScoreLevels(q.scoreLevels)
    if (q.decisionType === 'choice' && qChoices.length < 2) {
      return {
        success: false,
        message: `AI Decision question "${varName}" (choice) requires at least 2 options`,
      }
    }
    if (q.decisionType === 'score' && qLevels.length < 2) {
      return {
        success: false,
        message: `AI Decision question "${varName}" (score) requires at least 2 rubric levels`,
      }
    }

    const key = `q_${i}`
    const resolvedCriteria = applyTemplate(criteriaText, templateData)
    preparedQuestions.push({
      key,
      variableName: varName,
      decisionType: q.decisionType,
      threshold: q.threshold,
      choices: qChoices,
      scoreLevels: qLevels,
      batchItem: {
        key,
        decisionType: q.decisionType,
        resolvedCriteria,
        choices: qChoices,
        scoreLevels: qLevels,
      },
    })
  }

  const resolvedInput = applyTemplate(inputText, templateData)
  const resolvedSystemPrompt = systemPrompt
    ? applyTemplate(systemPrompt, templateData)
    : undefined

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  }
  applyDecisionAuthHeaders(headers, protocol, key)
  if (customHeaders) {
    for (const [hKey, hVal] of Object.entries(customHeaders)) {
      headers[hKey] = applyTemplate(hVal, templateData)
    }
  }

  const requestBody = buildBatchDecisionRequestBody({
    protocol,
    model,
    resolvedInput,
    resolvedSystemPrompt,
    items: preparedQuestions.map((p) => p.batchItem),
  })

  const maxRetries = context.isTestRun ? 1 : 5
  const retryDelays = [1000, 5000, 30000, 120000, 600000]

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      if (attempt > 0) {
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelays[attempt - 1])
        )
      }

      const response = await axios.post<unknown>(endpoint, requestBody, {
        headers,
        timeout: 60000,
      })

      if (response.status >= 200 && response.status < 300) {
        const batchPayload = extractBatchAnswersPayload(response.data)
        const extractedVariables: WorkflowData = {}
        const resultsByVar: Record<string, unknown> = {}

        for (const pq of preparedQuestions) {
          const evaluated = parseKeyedDecisionAnswer({
            batchPayload,
            key: pq.key,
            protocol,
            model,
            decisionType: pq.decisionType,
            config: {
              threshold: pq.threshold,
            },
            choices: pq.choices,
            scoreLevels: pq.scoreLevels,
          })

          if (!evaluated.success) {
            return {
              success: false,
              message: `Question "${pq.variableName}": ${evaluated.message}`,
            }
          }

          extractedVariables[pq.variableName] = evaluated.outputValue
          if (
            pq.decisionType === 'predicate' &&
            evaluated.probability !== undefined
          ) {
            extractedVariables[`${pq.variableName}_probability`] =
              evaluated.probability
          } else if (
            pq.decisionType === 'choice' &&
            evaluated.confidence !== undefined
          ) {
            extractedVariables[`${pq.variableName}_confidence`] =
              evaluated.confidence
          } else if (
            pq.decisionType === 'score' &&
            evaluated.level !== undefined
          ) {
            extractedVariables[`${pq.variableName}_level`] = evaluated.level
          }

          resultsByVar[pq.variableName] = {
            decisionType: evaluated.decisionType,
            value: evaluated.outputValue,
            reason: evaluated.reason,
            ...(evaluated.probability !== undefined
              ? { probability: evaluated.probability }
              : {}),
            ...(evaluated.choice !== undefined
              ? { choice: evaluated.choice }
              : {}),
            ...(evaluated.probabilities !== undefined
              ? { probabilities: evaluated.probabilities }
              : {}),
            ...(evaluated.confidence !== undefined
              ? { confidence: evaluated.confidence }
              : {}),
            ...(evaluated.score !== undefined
              ? { score: evaluated.score }
              : {}),
            ...(evaluated.level !== undefined
              ? { level: evaluated.level }
              : {}),
          }
        }

        return {
          success: true,
          message: `AI Decision evaluated ${preparedQuestions.length} question(s)`,
          data: {
            protocol,
            model,
            questionCount: preparedQuestions.length,
            results: resultsByVar,
          },
          extractedVariables,
        }
      } else {
        throw new Error(`AI API request failed with status: ${response.status}`)
      }
    } catch (error: unknown) {
      const axiosError = error as AxiosError
      const status = axiosError.response?.status
      const isRetryable =
        (status && (status >= 500 || status === 429)) || !axiosError.response

      if (isRetryable && attempt < maxRetries - 1) continue
      return {
        success: false,
        message: `AI Decision action failed: ${getErrorMessage(error)}`,
      }
    }
  }

  return {
    success: false,
    message: 'AI Decision action failed after max retries',
  }
}

/**
 * Dispatches execution of a single workflow node to its corresponding executor handler.
 */
const dispatchNodeExecution = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult | null> => {
  switch (node.type) {
    case 'action':
      return executeDiscordAction(node, context)
    case 'action-notion':
      return executeNotionAction(node, context)
    case 'action-http':
      return executeHttpRequestAction(node, context)
    case 'action-regex-replace':
      return executeRegexReplaceAction(node, context)
    case 'action-google-bridge':
      return executeGoogleBridgeAction(node, context)
    case 'action-url-decode':
      return executeUrlDecodeAction(node, context)
    case 'action-ai':
      return executeAiGenerateAction(node, context)
    case 'action-ai-decision':
      return executeAiDecisionAction(node, context)
    case 'condition':
      return executeCondition(node, context)
    case 'condition-ai':
      return executeAiCondition(node, context)
    default:
      return null
  }
}

/**
 * Collects nodes and edges reachable from a given starting node ID.
 */
const getReachableSubgraph = (
  startId: string,
  edges: WorkflowEdge[]
): { reachableNodes: Set<string>; reachableEdges: WorkflowEdge[] } => {
  const reachableNodes = new Set<string>([startId])
  const reachableEdges: WorkflowEdge[] = []
  const bfsQueue = [startId]

  while (bfsQueue.length > 0) {
    const curr = bfsQueue.shift()!
    for (const edge of edges) {
      if (edge.source === curr && edge.target !== startId) {
        reachableEdges.push(edge)
        if (!reachableNodes.has(edge.target)) {
          reachableNodes.add(edge.target)
          bfsQueue.push(edge.target)
        }
      }
    }
  }

  return { reachableNodes, reachableEdges }
}

/**
 * Executes a single workflow node in isolated fast-fail test mode without persisting workflow logs.
 */
export const executeSingleNode = async (
  node: WorkflowNode,
  context: WorkflowContext
): Promise<ActionResult> => {
  const testContext: WorkflowContext = {
    ...context,
    isTestRun: true,
  }
  const result = await dispatchNodeExecution(node, testContext)
  if (!result) {
    return {
      success: false,
      message: `Unsupported node type for single block test: ${node.type}`,
    }
  }
  return result
}

export const executeWorkflow = async (
  context: WorkflowContext,
  overrideWorkflowData?: UIConfig
): Promise<LogEntry[] | undefined> => {
  const { workflowId, triggerId, executionId, data } = context
  const completedSet = new Set<string>(context.completedNodeIds || [])
  let lastFailedNodeId: string | undefined = undefined
  const currentContext: WorkflowContext = {
    ...context,
    data: { ...context.data },
    results: { ...context.results },
  }

  try {
    let uiConfig: UIConfig
    if (overrideWorkflowData) {
      uiConfig = overrideWorkflowData
    } else {
      const workflow = await prisma.workflow.findUnique({
        where: { id: workflowId },
      })
      if (!workflow || !workflow.is_active || !workflow.ui_config) return
      uiConfig = workflow.ui_config as unknown as UIConfig
    }

    const { nodes, edges } = uiConfig
    const triggerNode = context.startNodeId
      ? nodes.find((n) => n.id === context.startNodeId)
      : nodes.find((n) => n.type.startsWith('trigger'))
    if (!triggerNode) throw new Error('No trigger node found')

    const { reachableNodes, reachableEdges } = getReachableSubgraph(
      triggerNode.id,
      edges
    )

    const pendingIncomingCount = new Map<string, number>()
    for (const nId of reachableNodes) {
      pendingIncomingCount.set(nId, 0)
    }
    for (const edge of reachableEdges) {
      pendingIncomingCount.set(
        edge.target,
        (pendingIncomingCount.get(edge.target) ?? 0) + 1
      )
    }

    const executionQueue: string[] = []
    const visited = new Set<string>([triggerNode.id])
    const queued = new Set<string>([triggerNode.id])
    const hasActiveParent = new Set<string>()
    const executionLogs: LogEntry[] = []

    const enqueueIfReady = (nodeId: string) => {
      if (!visited.has(nodeId) && !queued.has(nodeId)) {
        queued.add(nodeId)
        executionQueue.push(nodeId)
      }
    }

    const activateEdge = (edge: WorkflowEdge) => {
      const targetId = edge.target
      hasActiveParent.add(targetId)
      const remaining = (pendingIncomingCount.get(targetId) ?? 1) - 1
      pendingIncomingCount.set(targetId, remaining)
      if (remaining <= 0) {
        enqueueIfReady(targetId)
      }
    }

    const skipEdge = (edge: WorkflowEdge) => {
      const targetId = edge.target
      const remaining = (pendingIncomingCount.get(targetId) ?? 1) - 1
      pendingIncomingCount.set(targetId, remaining)
      if (remaining <= 0 && !visited.has(targetId) && !queued.has(targetId)) {
        if (hasActiveParent.has(targetId)) {
          enqueueIfReady(targetId)
        } else {
          visited.add(targetId)
          for (const outEdge of reachableEdges) {
            if (outEdge.source === targetId) {
              skipEdge(outEdge)
            }
          }
        }
      }
    }

    const resolveConditionBranchHandle = (
      node: WorkflowNode,
      result?: ActionResult
    ): string | null => {
      if (node.type === 'condition') {
        return result?.data?.result ? 'true' : 'false'
      }
      if (node.type === 'condition-ai') {
        const branchHandle = result?.data?.branchHandle
        if (typeof branchHandle === 'string' && branchHandle) {
          return branchHandle
        }
        return result?.data?.result ? 'true' : 'false'
      }
      return null
    }

    const propagateOutgoing = (
      node: WorkflowNode,
      nextHandle: string | null
    ) => {
      const outgoingEdges = reachableEdges.filter((e) => e.source === node.id)
      if (node.type === 'condition' || node.type === 'condition-ai') {
        for (const edge of outgoingEdges) {
          if (edge.sourceHandle === nextHandle) {
            activateEdge(edge)
          } else {
            skipEdge(edge)
          }
        }
      } else {
        for (const edge of outgoingEdges) {
          activateEdge(edge)
        }
      }
    }

    reachableEdges
      .filter((e) => e.source === triggerNode.id)
      .forEach(activateEdge)

    while (executionQueue.length > 0) {
      const nodeId = executionQueue.shift()!
      if (visited.has(nodeId)) continue
      visited.add(nodeId)
      const node = nodes.find((n) => n.id === nodeId)
      if (!node) continue

      // Skip nodes that already succeeded in an earlier attempt during retry
      if (completedSet.has(nodeId)) {
        const prevHandle = resolveConditionBranchHandle(
          node,
          currentContext.results[nodeId]
        )
        propagateOutgoing(node, prevHandle)
        continue
      }

      const actionResult: ActionResult = (await dispatchNodeExecution(
        node,
        currentContext
      )) ?? { success: true, message: 'Skipped' }

      if (actionResult.success && actionResult.extractedVariables) {
        currentContext.data = {
          ...currentContext.data,
          ...actionResult.extractedVariables,
        }
      }

      const nextHandle = resolveConditionBranchHandle(node, actionResult)

      const logEntry: LogEntry = {
        workflowId,
        triggerId,
        actionId: nodeId,
        status: actionResult.success ? 'SUCCESS' : 'FAILURE',
        message: actionResult.message,
        context: (actionResult.data || {}) as unknown as Prisma.InputJsonValue,
        executionId,
      }

      await prisma.log.create({
        data: logEntry as unknown as Prisma.LogCreateInput,
      })
      executionLogs.push(logEntry)

      if (!actionResult.success) {
        lastFailedNodeId = nodeId
        throw new Error(`Node ${nodeId} failed: ${actionResult.message}`)
      }

      completedSet.add(nodeId)
      if (actionResult.data) currentContext.results[nodeId] = actionResult

      propagateOutgoing(node, nextHandle)
    }
    return executionLogs
  } catch (error: unknown) {
    const errorMessage = getErrorMessage(error)
    let remarks: string | null = null

    if (errorMessage.toLowerCase().includes('discord')) {
      try {
        const response = await axios.get(
          'https://discordstatus.com/api/v2/status.json',
          { timeout: 3000 }
        )
        const statusIndicator = response.data?.status?.indicator
        const statusDesc = response.data?.status?.description
        if (statusIndicator && statusIndicator !== 'none') {
          remarks = `Potential Discord Outage detected: ${statusDesc} (indicator: ${statusIndicator})`
        }
      } catch {
        // Ignore status page fetch errors
      }
    }

    const failLog: LogEntry = {
      workflowId,
      triggerId,
      status: 'FAILURE',
      message: `Workflow failed: ${errorMessage}`,
      context: data as unknown as Prisma.InputJsonValue,
      executionId,
      remarks,
    }

    await prisma.log.create({
      data: failLog as unknown as Prisma.LogCreateInput,
    })

    if (!overrideWorkflowData) {
      const currentRetry = context.retryCount || 0
      if (currentRetry < 3) {
        const nextRetry = currentRetry + 1
        const delays = [10000, 60000, 300000] // 10s, 1m, 5m
        const delay = delays[currentRetry] || 10000

        const retryLog: LogEntry = {
          workflowId,
          triggerId,
          status: 'ENQUEUED',
          message: `Scheduled retry attempt ${nextRetry} of 3`,
          remarks: `Will execute in ${delay / 1000} seconds`,
          context: data as unknown as Prisma.InputJsonValue,
          executionId,
        }

        await prisma.log.create({
          data: retryLog as unknown as Prisma.LogCreateInput,
        })

        const retryContext: WorkflowContext = {
          ...context,
          data: currentContext.data,
          results: currentContext.results,
          completedNodeIds: Array.from(completedSet),
          failedNodeId: lastFailedNodeId,
          retryCount: nextRetry,
        }
        enqueueWithDelay(retryContext, delay)
      }
    }

    if (overrideWorkflowData) {
      const history = await prisma.log.findMany({ where: { executionId } })
      return [...(history as unknown as LogEntry[]), failLog]
    }
  }
}
