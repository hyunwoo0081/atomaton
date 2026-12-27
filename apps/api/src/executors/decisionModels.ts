import {
  AiChoiceOption,
  AiConditionConfig,
  AiDecisionApiProtocol,
  AiDecisionType,
  AiScoreOperator,
} from './types'

export type ResolvedDecisionProtocol = Exclude<AiDecisionApiProtocol, 'auto'>

export interface DecisionEvaluationResult {
  success: boolean
  message: string
  result: boolean
  branchHandle: string
  decisionType: AiDecisionType | 'boolean'
  protocol: ResolvedDecisionProtocol
  model: string
  probability?: number
  threshold?: number
  choice?: string
  probabilities?: Record<string, number>
  confidence?: number
  score?: number
  level?: string
  scoreOperator?: AiScoreOperator
  reason: string
  outputValue: unknown
}

const DEFAULT_ENDPOINTS: Record<
  Exclude<ResolvedDecisionProtocol, 'chat-completions'>,
  string
> = {
  'openai-decisions': 'https://api.openai.com/v1/decisions',
  'gemini-decisions':
    'https://generativelanguage.googleapis.com/v1beta/decisions',
  'typesafe-systemone': 'https://api.typesafe.ai/v1/systemone',
  'openrouter-decisions': 'https://openrouter.ai/api/v1/decisions',
  'perplexity-decisions': 'https://api.perplexity.ai/v1/decisions',
}

/**
 * Infers which Decision API protocol (or OpenAI-compatible chat-completions fallback)
 * should be used from explicit configuration, baseUrl, and model name.
 */
export const detectDecisionProtocol = (
  baseUrl?: string,
  model?: string,
  explicitProtocol?: AiDecisionApiProtocol
): ResolvedDecisionProtocol => {
  if (explicitProtocol && explicitProtocol !== 'auto') {
    return explicitProtocol
  }

  const url = (baseUrl || '').trim().toLowerCase().replace(/\/+$/, '')
  const normalizedModel = (model || '').trim().toLowerCase()

  if (url.endsWith('/systemone') || url.includes('api.typesafe.ai')) {
    return 'typesafe-systemone'
  }

  if (url.endsWith('/decisions')) {
    if (
      url.includes('generativelanguage.googleapis.com') ||
      normalizedModel.startsWith('gemini-decision')
    ) {
      return 'gemini-decisions'
    }
    if (url.includes('openrouter.ai')) {
      return 'openrouter-decisions'
    }
    if (url.includes('api.perplexity.ai')) {
      return 'perplexity-decisions'
    }
    return 'openai-decisions'
  }

  if (
    normalizedModel.startsWith('gpt-6-luna') ||
    (normalizedModel.startsWith('gpt-') && normalizedModel.includes('luna'))
  ) {
    return 'openai-decisions'
  }
  if (normalizedModel.startsWith('gemini-decision')) {
    return 'gemini-decisions'
  }
  if (normalizedModel.startsWith('jev-')) {
    return url.includes('openrouter.ai')
      ? 'openrouter-decisions'
      : 'typesafe-systemone'
  }
  if (
    normalizedModel.startsWith('typesafe/') ||
    normalizedModel.startsWith('liquid/') ||
    normalizedModel.startsWith('cloudflare/') ||
    normalizedModel.startsWith('perplexity/pplx-decider')
  ) {
    return 'openrouter-decisions'
  }
  if (normalizedModel.startsWith('pplx-decider')) {
    return url.includes('openrouter.ai')
      ? 'openrouter-decisions'
      : 'perplexity-decisions'
  }

  return 'chat-completions'
}

/**
 * Resolves the target HTTP endpoint for a given Decision API protocol and optional account/node baseUrl.
 */
export const resolveDecisionEndpoint = (
  baseUrl: string | undefined,
  protocol: ResolvedDecisionProtocol
): string => {
  const cleaned = (baseUrl || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/, '')

  if (protocol === 'chat-completions') {
    const base = cleaned || 'https://api.openai.com/v1'
    return `${base}/chat/completions`
  }

  if (!cleaned) {
    return DEFAULT_ENDPOINTS[protocol]
  }

  if (protocol === 'typesafe-systemone') {
    if (cleaned.endsWith('/systemone')) return cleaned
    if (cleaned.endsWith('/decisions') || !cleaned.includes('typesafe.ai')) {
      // Allow custom proxies or account URLs unless switching away from generic OpenAI/OpenRouter root
      if (cleaned.includes('typesafe.ai')) {
        return `${cleaned}/systemone`
      }
      return DEFAULT_ENDPOINTS['typesafe-systemone']
    }
    return `${cleaned}/systemone`
  }

  if (cleaned.endsWith('/decisions')) {
    return cleaned
  }

  if (protocol === 'gemini-decisions') {
    if (cleaned.endsWith('/openai')) {
      return `${cleaned.slice(0, -'/openai'.length)}/decisions`
    }
    if (cleaned.includes('generativelanguage.googleapis.com')) {
      return `${cleaned}/decisions`
    }
    return DEFAULT_ENDPOINTS['gemini-decisions']
  }

  if (
    protocol === 'perplexity-decisions' &&
    !cleaned.includes('perplexity.ai')
  ) {
    return DEFAULT_ENDPOINTS['perplexity-decisions']
  }

  if (
    protocol === 'openrouter-decisions' &&
    !cleaned.includes('openrouter.ai')
  ) {
    return DEFAULT_ENDPOINTS['openrouter-decisions']
  }

  return `${cleaned}/decisions`
}

/**
 * Applies provider-appropriate authentication headers for Decision APIs.
 */
export const applyDecisionAuthHeaders = (
  headers: Record<string, string>,
  protocol: ResolvedDecisionProtocol,
  apiKey?: string
): void => {
  if (!apiKey) return
  if (protocol === 'gemini-decisions') {
    headers['x-goog-api-key'] = apiKey
    return
  }
  headers['Authorization'] = `Bearer ${apiKey}`
}

export const normalizeChoiceOptions = (
  choices?: AiChoiceOption[]
): AiChoiceOption[] => {
  if (!Array.isArray(choices)) return []
  const seen = new Set<string>()
  const result: AiChoiceOption[] = []
  for (const item of choices) {
    const value = typeof item?.value === 'string' ? item.value.trim() : ''
    if (!value || seen.has(value)) continue
    seen.add(value)
    const description =
      typeof item?.description === 'string' && item.description.trim()
        ? item.description.trim()
        : undefined
    result.push({ value, description })
  }
  return result
}

export const normalizeScoreLevels = (levels?: string[]): string[] => {
  if (!Array.isArray(levels)) return []
  return levels
    .map((lvl) => (typeof lvl === 'string' ? lvl.trim() : ''))
    .filter(Boolean)
}

export const compareScore = (
  score: number,
  operator: AiScoreOperator,
  threshold: number
): boolean => {
  switch (operator) {
    case 'gt':
      return score > threshold
    case 'lte':
      return score <= threshold
    case 'lt':
      return score < threshold
    case 'gte':
    default:
      return score >= threshold
  }
}

const formatScoreOperatorSymbol = (operator: AiScoreOperator): string => {
  switch (operator) {
    case 'gt':
      return '>'
    case 'lte':
      return '<='
    case 'lt':
      return '<'
    case 'gte':
    default:
      return '>='
  }
}

/**
 * Resolves the effective decision problem type. Native Decision APIs default omitted
 * decisionType to 'predicate' (noul), whereas standard Chat Completions keeps legacy boolean mode.
 */
export const resolveEffectiveDecisionType = (
  configuredType: AiDecisionType | undefined,
  protocol: ResolvedDecisionProtocol
): AiDecisionType | 'boolean' => {
  if (configuredType) return configuredType
  return protocol === 'chat-completions' ? 'boolean' : 'predicate'
}

const buildChoiceCriteriaMap = (
  choices: AiChoiceOption[],
  fallbackToKey: boolean
): Record<string, string> => {
  const map: Record<string, string> = {}
  for (const opt of choices) {
    map[opt.value] = opt.description ?? (fallbackToKey ? opt.value : '')
  }
  return map
}

const buildChatFallbackRequest = (
  model: string,
  decisionType: AiDecisionType | 'boolean',
  resolvedInput: string,
  instructions: string,
  choices: AiChoiceOption[],
  scoreLevels: string[]
): Record<string, unknown> => {
  let systemContent = ''
  let userContent = `[Input Text]\n${resolvedInput}\n\n[Criteria]\n${instructions}`

  if (decisionType === 'predicate') {
    systemContent =
      'You are a calibrated binary decision agent (Predicate / Noul). ' +
      'Estimate the probability between 0.0 and 1.0 that the criteria holds true for the input. ' +
      'You MUST respond with ONLY a valid JSON object: ' +
      '{"probability": 0.85, "result": true, "reason": "concise explanation"}.'
  } else if (decisionType === 'choice') {
    const optionLines = choices
      .map((c) =>
        c.description ? `- ${c.value}: ${c.description}` : `- ${c.value}`
      )
      .join('\n')
    systemContent =
      'You are a strict categorical decision agent (Choice). ' +
      'Select the single best matching option key from the allowed choices. ' +
      'You MUST respond with ONLY a valid JSON object: ' +
      '{"choice": "<exact option key>", "confidence": 0.9, "probabilities": {"<option>": 0.9}, "reason": "concise explanation"}.'
    userContent = `${userContent}\n\n[Allowed Choices]\n${optionLines}`
  } else if (decisionType === 'score') {
    const levelLines = scoreLevels
      .map((lvl, idx) => `${idx}: ${lvl}`)
      .join('\n')
    systemContent =
      `You are a strict ordinal rubric evaluator (Score). Score the input on the scale from 0 to ${scoreLevels.length - 1}. ` +
      'You MUST respond with ONLY a valid JSON object: ' +
      '{"score": 1.5, "levelIndex": 2, "confidence": 0.9, "reason": "concise explanation"}.'
    userContent = `${userContent}\n\n[Ordered Rubric Levels (0-indexed)]\n${levelLines}`
  } else {
    systemContent =
      'You are a strict boolean evaluation agent. Analyze the input against the criteria. ' +
      'You MUST respond with ONLY a valid JSON object in the exact format: ' +
      '{"result": true, "reason": "concise explanation"} or {"result": false, "reason": "concise explanation"}.'
  }

  return {
    model,
    messages: [
      { role: 'system', content: systemContent },
      { role: 'user', content: userContent },
    ],
    temperature: 0.1,
    response_format: { type: 'json_object' },
  }
}

/**
 * Builds the HTTP request body for the resolved Decision API or Chat Completions fallback.
 */
export const buildDecisionRequestBody = (params: {
  protocol: ResolvedDecisionProtocol
  model: string
  decisionType: AiDecisionType | 'boolean'
  resolvedInput: string
  resolvedCriteria: string
  resolvedSystemPrompt?: string
  choices: AiChoiceOption[]
  scoreLevels: string[]
}): Record<string, unknown> => {
  const {
    protocol,
    model,
    decisionType,
    resolvedInput,
    resolvedCriteria,
    resolvedSystemPrompt,
    choices,
    scoreLevels,
  } = params

  const combinedInstructions = resolvedSystemPrompt
    ? `${resolvedSystemPrompt}\n\n${resolvedCriteria}`
    : resolvedCriteria

  if (protocol === 'chat-completions') {
    return buildChatFallbackRequest(
      model,
      decisionType,
      resolvedInput,
      combinedInstructions,
      choices,
      scoreLevels
    )
  }

  const effectiveType: AiDecisionType =
    decisionType === 'boolean' ? 'predicate' : decisionType

  if (protocol === 'openai-decisions') {
    const question: Record<string, unknown> = {
      name: 'decision',
      type: effectiveType,
      instructions: combinedInstructions,
    }
    if (effectiveType === 'choice') {
      question.choices = choices.map((c) => c.value)
      const described = choices.filter((c) => c.description)
      if (described.length > 0) {
        question.instructions = `${combinedInstructions}\n\nChoices:\n${described
          .map((c) => `- ${c.value}: ${c.description}`)
          .join('\n')}`
      }
    } else if (effectiveType === 'score') {
      question.levels = scoreLevels
    }

    return {
      model,
      input: resolvedInput,
      questions: [question],
    }
  }

  // Gemini Decisions, TypeSafe SystemOne, OpenRouter Decisions, Perplexity Decisions
  const mappedType = effectiveType === 'predicate' ? 'noul' : effectiveType
  const questionSpec: Record<string, unknown> = {
    type: mappedType,
    instructions: combinedInstructions,
  }
  if (mappedType === 'choice') {
    questionSpec.criteria = buildChoiceCriteriaMap(
      choices,
      protocol !== 'gemini-decisions'
    )
  } else if (mappedType === 'score') {
    questionSpec.criteria = scoreLevels
  }

  if (protocol === 'gemini-decisions') {
    return {
      model,
      input: resolvedInput,
      questions: {
        decision: questionSpec,
      },
    }
  }

  return {
    model,
    state: resolvedInput,
    questions: {
      decision: questionSpec,
    },
  }
}

const stripMarkdownJsonFence = (raw: string): string =>
  raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()

const extractNativeAnswerRecord = (
  rawData: Record<string, unknown>
): Record<string, unknown> | null => {
  const answers = rawData.answers
  if (Array.isArray(answers) && answers.length > 0) {
    const matched =
      answers.find(
        (item) =>
          item &&
          typeof item === 'object' &&
          (item as Record<string, unknown>).name === 'decision'
      ) || answers[0]
    if (matched && typeof matched === 'object') {
      return matched as Record<string, unknown>
    }
  }
  if (answers && typeof answers === 'object' && !Array.isArray(answers)) {
    const map = answers as Record<string, unknown>
    const candidate = map.decision ?? Object.values(map)[0]
    if (candidate && typeof candidate === 'object') {
      return candidate as Record<string, unknown>
    }
  }
  return null
}

const toFiniteNumber = (val: unknown): number | undefined => {
  if (typeof val === 'number' && Number.isFinite(val)) return val
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val)
    if (Number.isFinite(num)) return num
  }
  return undefined
}

const toProbabilityMap = (val: unknown): Record<string, number> | undefined => {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
    const num = toFiniteNumber(v)
    if (num !== undefined) out[k] = num
  }
  return Object.keys(out).length > 0 ? out : undefined
}

const matchChoiceValue = (
  rawChoice: unknown,
  probabilities: Record<string, number> | undefined,
  choices: AiChoiceOption[]
): string | undefined => {
  const allowed = choices.map((c) => c.value)
  if (typeof rawChoice === 'string') {
    const trimmed = rawChoice.trim()
    const exact = allowed.find((opt) => opt === trimmed)
    if (exact) return exact
    const ci = allowed.find(
      (opt) => opt.toLowerCase() === trimmed.toLowerCase()
    )
    if (ci) return ci
  }
  if (probabilities) {
    let bestKey: string | undefined
    let bestProb = -Infinity
    for (const opt of allowed) {
      const p = probabilities[opt]
      if (typeof p === 'number' && p > bestProb) {
        bestProb = p
        bestKey = opt
      }
    }
    if (bestKey) return bestKey
  }
  return undefined
}

/**
 * Normalizes responses from either native Decision APIs or structured Chat Completions
 * into a unified workflow routing & variable-extraction structure.
 */
export const parseDecisionResponse = (params: {
  rawData: unknown
  protocol: ResolvedDecisionProtocol
  model: string
  decisionType: AiDecisionType | 'boolean'
  config: AiConditionConfig
  choices: AiChoiceOption[]
  scoreLevels: string[]
}): DecisionEvaluationResult => {
  const {
    rawData,
    protocol,
    model,
    decisionType,
    config,
    choices,
    scoreLevels,
  } = params

  const dataObj =
    rawData && typeof rawData === 'object'
      ? (rawData as Record<string, unknown>)
      : {}

  let answerObj: Record<string, unknown> | null =
    extractNativeAnswerRecord(dataObj)
  let rawTextContent = ''

  if (!answerObj) {
    const chatChoices = dataObj.choices
    if (Array.isArray(chatChoices) && chatChoices.length > 0) {
      const first = chatChoices[0] as Record<string, unknown> | undefined
      const msg = first?.message as Record<string, unknown> | undefined
      rawTextContent =
        typeof msg?.content === 'string' ? msg.content.trim() : ''
    }
    if (rawTextContent) {
      try {
        const parsed = JSON.parse(stripMarkdownJsonFence(rawTextContent))
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          answerObj = parsed as Record<string, unknown>
        }
      } catch {
        answerObj = null
      }
    }
  }

  // 1. Legacy Boolean Mode
  if (decisionType === 'boolean') {
    let isMet = false
    let reason = ''
    if (answerObj) {
      isMet = Boolean(answerObj.result)
      reason = typeof answerObj.reason === 'string' ? answerObj.reason : ''
    } else {
      const lower = rawTextContent.toLowerCase()
      if (lower.includes('"result": true') || lower.includes('"result":true')) {
        isMet = true
      } else if (
        lower.includes('"result": false') ||
        lower.includes('"result":false')
      ) {
        isMet = false
      } else {
        isMet = lower.startsWith('true') || lower.startsWith('yes')
      }
      reason = rawTextContent
    }
    return {
      success: true,
      message: `AI Condition evaluated to ${isMet}${reason ? `: ${reason}` : ''}`,
      result: isMet,
      branchHandle: isMet ? 'true' : 'false',
      decisionType: 'boolean',
      protocol,
      model,
      reason,
      outputValue: isMet,
    }
  }

  // 2. Predicate (Noul) Mode
  if (decisionType === 'predicate') {
    const threshold =
      typeof config.threshold === 'number' && Number.isFinite(config.threshold)
        ? Math.min(1, Math.max(0, config.threshold))
        : 0.5

    let prob = answerObj
      ? (toFiniteNumber(answerObj.probability) ??
        toFiniteNumber(answerObj.noul))
      : undefined
    if (
      prob === undefined &&
      answerObj &&
      typeof answerObj.result === 'boolean'
    ) {
      prob = answerObj.result ? 1 : 0
    }
    if (prob === undefined && rawTextContent) {
      const lower = rawTextContent.toLowerCase()
      if (lower.startsWith('true') || lower.startsWith('yes')) prob = 1
      else if (lower.startsWith('false') || lower.startsWith('no')) prob = 0
    }

    if (prob === undefined) {
      return {
        success: false,
        message: 'Decision API response missing predicate/noul probability',
        result: false,
        branchHandle: 'false',
        decisionType: 'predicate',
        protocol,
        model,
        threshold,
        reason: '',
        outputValue: false,
      }
    }

    const clampedProb = Math.min(1, Math.max(0, prob))
    const confidence = answerObj
      ? toFiniteNumber(answerObj.confidence)
      : undefined
    const isMet = clampedProb >= threshold
    const rawReason =
      answerObj && typeof answerObj.reason === 'string'
        ? answerObj.reason.trim()
        : ''
    const reason =
      rawReason ||
      `predicate(noul)=${clampedProb.toFixed(3)} (threshold=${threshold})`

    return {
      success: true,
      message: `AI Decision (predicate) evaluated to ${isMet} [p=${clampedProb.toFixed(3)} >= ${threshold}]`,
      result: isMet,
      branchHandle: isMet ? 'true' : 'false',
      decisionType: 'predicate',
      protocol,
      model,
      probability: clampedProb,
      threshold,
      confidence,
      reason,
      outputValue: isMet,
    }
  }

  // 3. Choice Mode
  if (decisionType === 'choice') {
    const probabilities = answerObj
      ? toProbabilityMap(answerObj.probabilities)
      : undefined
    const rawSelected = answerObj
      ? (answerObj.choice ?? answerObj.selectedOption ?? answerObj.selected)
      : undefined
    const selectedChoice = matchChoiceValue(rawSelected, probabilities, choices)

    if (!selectedChoice) {
      return {
        success: false,
        message: `Decision API response did not match any configured choice (${choices
          .map((c) => c.value)
          .join(', ')})`,
        result: false,
        branchHandle: 'false',
        decisionType: 'choice',
        protocol,
        model,
        probabilities,
        reason: '',
        outputValue: '',
      }
    }

    const confidence = answerObj
      ? toFiniteNumber(answerObj.confidence)
      : probabilities?.[selectedChoice]

    const useBinaryRouting = config.choiceRoutingMode === 'binary'
    const passList = Array.isArray(config.passChoices)
      ? config.passChoices.map((s) => s.trim()).filter(Boolean)
      : []

    const isMet = useBinaryRouting ? passList.includes(selectedChoice) : true
    const branchHandle = useBinaryRouting
      ? isMet
        ? 'true'
        : 'false'
      : selectedChoice

    const rawReason =
      answerObj && typeof answerObj.reason === 'string'
        ? answerObj.reason.trim()
        : ''
    const reason =
      rawReason ||
      `choice="${selectedChoice}"${confidence !== undefined ? ` (confidence=${confidence.toFixed(3)})` : ''}`

    return {
      success: true,
      message: `AI Decision (choice) selected "${selectedChoice}"${useBinaryRouting ? ` -> ${branchHandle}` : ''}`,
      result: isMet,
      branchHandle,
      decisionType: 'choice',
      protocol,
      model,
      choice: selectedChoice,
      probabilities,
      confidence,
      reason,
      outputValue: selectedChoice,
    }
  }

  // 4. Score Mode
  const scoreOp: AiScoreOperator = config.scoreOperator || 'gte'
  const threshold =
    typeof config.threshold === 'number' && Number.isFinite(config.threshold)
      ? config.threshold
      : 1

  const rawScore = answerObj
    ? (toFiniteNumber(answerObj.score) ??
      toFiniteNumber(answerObj.expectedScore) ??
      toFiniteNumber(answerObj.expected_score) ??
      toFiniteNumber(answerObj.levelIndex))
    : undefined

  if (rawScore === undefined) {
    return {
      success: false,
      message: 'Decision API response missing score value',
      result: false,
      branchHandle: 'false',
      decisionType: 'score',
      protocol,
      model,
      threshold,
      scoreOperator: scoreOp,
      reason: '',
      outputValue: 0,
    }
  }

  const probabilities = answerObj
    ? toProbabilityMap(answerObj.probabilities)
    : undefined
  const confidence = answerObj
    ? toFiniteNumber(answerObj.confidence)
    : undefined
  const clampedIdx = Math.min(
    Math.max(0, scoreLevels.length - 1),
    Math.max(0, Math.round(rawScore))
  )
  const level =
    answerObj && typeof answerObj.level === 'string' && answerObj.level.trim()
      ? answerObj.level.trim()
      : scoreLevels[clampedIdx]

  const isMet = compareScore(rawScore, scoreOp, threshold)
  const opSymbol = formatScoreOperatorSymbol(scoreOp)
  const rawReason =
    answerObj && typeof answerObj.reason === 'string'
      ? answerObj.reason.trim()
      : ''
  const reason =
    rawReason ||
    `score=${rawScore.toFixed(2)}${level ? ` [${level}]` : ''} (${opSymbol} ${threshold})`

  return {
    success: true,
    message: `AI Decision (score) evaluated to ${rawScore.toFixed(2)}${level ? ` [${level}]` : ''} (${opSymbol} ${threshold}) -> ${isMet}`,
    result: isMet,
    branchHandle: isMet ? 'true' : 'false',
    decisionType: 'score',
    protocol,
    model,
    score: rawScore,
    level,
    threshold,
    scoreOperator: scoreOp,
    probabilities,
    confidence,
    reason,
    outputValue: rawScore,
  }
}
