export type NodeCategory = 'Trigger' | 'Logic' | 'Action'

export interface NodeCatalogItem {
  type: string
  label: string
  description: string
  usageHint: string
  category: NodeCategory
}

/**
 * Single source of truth for workflow node blocks shown across the Editor Sidebar,
 * Node Selection Modal, and canvas node tooltips.
 */
export const NODE_CATALOG: NodeCatalogItem[] = [
  {
    type: 'trigger',
    label: 'IMAP Email',
    description:
      '지정한 이메일함(IMAP)에 새 메일이 도착하면 워크플로우를 자동 시작합니다.',
    usageHint: '발신자·제목 필터와 함께 주문/문의 메일 감지에 활용',
    category: 'Trigger',
  },
  {
    type: 'trigger-webhook',
    label: 'Incoming Webhook',
    description:
      '외부 서비스나 스크립트에서 HTTP POST 요청을 받으면 워크플로우를 즉시 실행합니다.',
    usageHint: '고유 Webhook URL과 API 키로 실시간 이벤트 수신',
    category: 'Trigger',
  },
  {
    type: 'condition',
    label: 'Condition (If/Else)',
    description:
      '텍스트 포함·일치·숫자 비교 등 규칙에 따라 True / False 경로로 분기합니다.',
    usageHint: 'AND / OR 조건 조합으로 후속 실행 대상 필터링',
    category: 'Logic',
  },
  {
    type: 'condition-ai',
    label: 'AI Condition (LLM / Decision)',
    description:
      'LLM 또는 전용 Decision 모델(Predicate·Noul / Choice / Score)로 문맥을 분류·채점해 워크플로우를 분기합니다.',
    usageHint:
      'Yes/No 확률 임계값, 다중 선택지 라우팅, 심각도 점수 판정에 활용',
    category: 'Logic',
  },
  {
    type: 'action',
    label: 'Discord Webhook',
    description:
      '지정한 Discord 채널 웹훅으로 알림 메시지나 처리 결과를 전송합니다.',
    usageHint: '{{변수}} 템플릿 지원, 2000자 초과 시 자동 분할 전송',
    category: 'Action',
  },
  {
    type: 'action-ai',
    label: 'AI Generation (LLM)',
    description:
      'AI(LLM)를 호출해 요약·응답 생성·JSON 추출 결과를 다음 블록용 변수에 저장합니다.',
    usageHint: '계정별 AI API 키 연결 및 {{출력변수}}로 후속 노드 전달',
    category: 'Action',
  },
  {
    type: 'action-ai-decision',
    label: 'AI Decision (Multi-Question)',
    description:
      '하나의 블록에서 여러 Predicate(Noul)·Choice·Score 질문을 한 번에 평가해 각 질문 결과를 개별 변수로 저장합니다.',
    usageHint:
      '긴급여부·부서분류·심각도 등을 한 번의 Decision 호출로 추출해 후속 블록에 전달',
    category: 'Action',
  },
  {
    type: 'action-notion',
    label: 'Notion Page',
    description:
      '연동된 Notion 데이터베이스에 워크플로우 데이터를 기반으로 새 페이지를 생성합니다.',
    usageHint: '고객 문의·결제 내역·이메일 요약 자동 아카이빙',
    category: 'Action',
  },
  {
    type: 'action-http',
    label: 'HTTP Request',
    description:
      '외부 REST API를 호출(GET/POST 등)하고 응답 JSON 필드를 변수로 추출합니다.',
    usageHint: '사내 API·외부 웹훅 호출 및 Response Mapping 지원',
    category: 'Action',
  },
  {
    type: 'action-regex-replace',
    label: 'Regex Replace',
    description:
      '정규표현식 치환 규칙을 순서대로 적용해 텍스트를 정제·가공한 뒤 변수로 저장합니다.',
    usageHint: 'HTML/태그 제거, 문자열 포맷 정리 등 전처리용',
    category: 'Action',
  },
  {
    type: 'action-google-bridge',
    label: 'Google Bridge',
    description:
      'Google Apps Script 웹 앱과 연동해 Google Sheets 행 추가나 Gmail 작업을 실행합니다.',
    usageHint: '스프레드시트 기록 및 Google Workspace 연동 브리지',
    category: 'Action',
  },
  {
    type: 'action-url-decode',
    label: 'URL Decode',
    description:
      '텍스트 안의 URL 인코딩(%XX) 링크를 사람이 읽을 수 있는 원문 주소로 디코딩합니다.',
    usageHint: '한글 깨짐 URL이나 인코딩된 링크 본문 복원에 활용',
    category: 'Action',
  },
]

export const getNodeCatalogItem = (
  type?: string
): NodeCatalogItem | undefined => {
  if (!type) return undefined
  return NODE_CATALOG.find((item) => item.type === type)
}
