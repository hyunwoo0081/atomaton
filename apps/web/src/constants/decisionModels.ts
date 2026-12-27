import type { AiDecisionApiProtocol } from '../types/workflow'

export interface DecisionModelPreset {
  id: string
  label: string
  provider: string
  protocol: Exclude<AiDecisionApiProtocol, 'auto'>
  defaultBaseUrl: string
  primitives: string[]
  summary: string
}

/**
 * Curated catalog of Decision (System One) models and compatible LLM options
 * supported by the AI Condition block.
 */
export const DECISION_MODEL_PRESETS: DecisionModelPreset[] = [
  {
    id: 'gpt-6-luna',
    label: 'OpenAI · gpt-6-luna (Decisions API)',
    provider: 'OpenAI',
    protocol: 'openai-decisions',
    defaultBaseUrl: 'https://api.openai.com/v1/decisions',
    primitives: ['predicate', 'choice', 'score'],
    summary:
      'OpenAI Decisions API (/v1/decisions). 텍스트 생성 없이 확률·선택·루브릭 점수를 고속 반환합니다.',
  },
  {
    id: 'gemini-decision-2',
    label: 'Google · gemini-decision-2 (Decisions API)',
    provider: 'Google Gemini',
    protocol: 'gemini-decisions',
    defaultBaseUrl:
      'https://generativelanguage.googleapis.com/v1beta/decisions',
    primitives: ['noul', 'choice', 'score'],
    summary:
      'Gemini Decision 2 (/v1beta/decisions). [0, 1] 전체 구간 확률 보정 및 출력 토큰 과금 0 지원.',
  },
  {
    id: 'gemini-decision-1',
    label: 'Google · gemini-decision-1 (Decisions API)',
    provider: 'Google Gemini',
    protocol: 'gemini-decisions',
    defaultBaseUrl:
      'https://generativelanguage.googleapis.com/v1beta/decisions',
    primitives: ['noul', 'choice', 'score'],
    summary:
      'Gemini Decision 1 (/v1beta/decisions). 0.01~0.99 확률 범위로 안정적 분류·분기 수행.',
  },
  {
    id: 'jev-latest',
    label: 'TypeSafe AI · jev-latest (System One)',
    provider: 'TypeSafe AI',
    protocol: 'typesafe-systemone',
    defaultBaseUrl: 'https://api.typesafe.ai/v1/systemone',
    primitives: ['noul', 'choice', 'score'],
    summary:
      'TypeSafe AI Jev 최신 버전 (/v1/systemone). 초저지연 System One 판단 전용 모델.',
  },
  {
    id: 'jev-1.14',
    label: 'TypeSafe AI · jev-1.14 (System One)',
    provider: 'TypeSafe AI',
    protocol: 'typesafe-systemone',
    defaultBaseUrl: 'https://api.typesafe.ai/v1/systemone',
    primitives: ['noul', 'choice', 'score'],
    summary: 'TypeSafe AI Jev v1.14 고정 버전 (/v1/systemone).',
  },
  {
    id: 'pplx-decider',
    label: 'Perplexity · pplx-decider (Decisions API)',
    provider: 'Perplexity',
    protocol: 'perplexity-decisions',
    defaultBaseUrl: 'https://api.perplexity.ai/v1/decisions',
    primitives: ['noul', 'choice', 'score'],
    summary: 'Perplexity Decider (/v1/decisions). 긴 문맥 기반 판단 및 라우팅.',
  },
  {
    id: 'pplx-decider-flash',
    label: 'Perplexity · pplx-decider-flash (Decisions API)',
    provider: 'Perplexity',
    protocol: 'perplexity-decisions',
    defaultBaseUrl: 'https://api.perplexity.ai/v1/decisions',
    primitives: ['noul', 'choice', 'score'],
    summary: 'Perplexity Decider 경량 고속 모델 (/v1/decisions).',
  },
  {
    id: 'typesafe/jev-1.14',
    label: 'OpenRouter · typesafe/jev-1.14',
    provider: 'OpenRouter',
    protocol: 'openrouter-decisions',
    defaultBaseUrl: 'https://openrouter.ai/api/v1/decisions',
    primitives: ['noul', 'choice', 'score'],
    summary: 'OpenRouter Decisions API (/api/v1/decisions)로 Jev 호출.',
  },
  {
    id: 'liquid/d1.2',
    label: 'OpenRouter · liquid/d1.2 (Liquid AI)',
    provider: 'OpenRouter',
    protocol: 'openrouter-decisions',
    defaultBaseUrl: 'https://openrouter.ai/api/v1/decisions',
    primitives: ['noul', 'choice', 'score'],
    summary: 'OpenRouter 경유 Liquid AI 초고속 상태공간 판단 모델.',
  },
  {
    id: 'cloudflare/clef-flash',
    label: 'OpenRouter · cloudflare/clef-flash',
    provider: 'OpenRouter',
    protocol: 'openrouter-decisions',
    defaultBaseUrl: 'https://openrouter.ai/api/v1/decisions',
    primitives: ['noul', 'choice', 'score'],
    summary: 'OpenRouter 경유 Cloudflare Clef Flash 판단 모델.',
  },
  {
    id: 'perplexity/pplx-decider-v1.3',
    label: 'OpenRouter · perplexity/pplx-decider-v1.3',
    provider: 'OpenRouter',
    protocol: 'openrouter-decisions',
    defaultBaseUrl: 'https://openrouter.ai/api/v1/decisions',
    primitives: ['noul', 'choice', 'score'],
    summary: 'OpenRouter 경유 Perplexity Decider v1.3.',
  },
]

export const findDecisionModelPreset = (
  model?: string
): DecisionModelPreset | undefined => {
  const normalized = (model || '').trim().toLowerCase()
  if (!normalized) return undefined
  return DECISION_MODEL_PRESETS.find((m) => m.id.toLowerCase() === normalized)
}
