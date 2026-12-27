// apps/api/src/executors/__tests__/ai.spec.ts
process.env.MASTER_KEY = 'this_is_a_32_byte_test_key_!!!!'

import { describe, it, expect, vi, beforeEach } from 'vitest'
import axios from 'axios'
import {
  executeAiGenerateAction,
  executeAiDecisionAction,
  executeAiCondition,
  executeWorkflow,
} from '../executor'
import {
  WorkflowContext,
  WorkflowNode,
  AiGenerateActionConfig,
  AiDecisionActionConfig,
  AiConditionConfig,
  UIConfig,
} from '../types'

import prisma from '@atomaton/db'

vi.mock('axios', () => {
  return {
    default: {
      post: vi.fn(),
      get: vi.fn(),
      isAxiosError: vi.fn((err) => !!err?.isAxiosError),
    },
  }
})

vi.mock('@atomaton/db', () => ({
  default: {
    workflow: { findUnique: vi.fn() },
    account: { findUnique: vi.fn() },
    log: {
      create: vi.fn().mockResolvedValue({}),
      findMany: vi.fn().mockResolvedValue([]),
    },
  },
  decrypt: vi.fn((value: string) =>
    value.startsWith('enc:') ? value.slice(4) : value
  ),
  LogStatus: { SUCCESS: 'SUCCESS', FAILURE: 'FAILURE' },
}))

describe('AI Action and Condition Executors', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('executeAiGenerateAction', () => {
    it('should fail if prompt is missing', async () => {
      const node: WorkflowNode = {
        id: 'ai-gen-1',
        type: 'action-ai',
        data: {
          label: 'AI Generate',
          config: {
            outputVariable: 'summary',
          } as AiGenerateActionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: {},
        results: {},
      }

      const result = await executeAiGenerateAction(node, context)
      expect(result.success).toBe(false)
      expect(result.message).toContain('prompt is missing')
    })

    it('should fail if outputVariable is missing', async () => {
      const node: WorkflowNode = {
        id: 'ai-gen-1',
        type: 'action-ai',
        data: {
          label: 'AI Generate',
          config: {
            prompt: 'Summarize {{body}}',
          } as AiGenerateActionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: { body: 'Hello world' },
        results: {},
      }

      const result = await executeAiGenerateAction(node, context)
      expect(result.success).toBe(false)
      expect(result.message).toContain('outputVariable is missing')
    })

    it('should generate text using default OpenAI endpoint and extract variable', async () => {
      const mockPost = vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          choices: [
            {
              message: {
                content: 'This is a concise summary.',
              },
            },
          ],
        },
      })

      const node: WorkflowNode = {
        id: 'ai-gen-1',
        type: 'action-ai',
        data: {
          label: 'AI Generate',
          config: {
            prompt: 'Summarize: {{trigger.text}}',
            apiKey: 'sk-test-key',
            outputVariable: 'ai_summary',
          } as AiGenerateActionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: { trigger: { text: 'Long email content here' } },
        results: {},
      }

      const result = await executeAiGenerateAction(node, context)
      expect(result.success).toBe(true)
      expect(result.extractedVariables?.ai_summary).toBe(
        'This is a concise summary.'
      )
      expect(mockPost).toHaveBeenCalledWith(
        'https://api.openai.com/v1/chat/completions',
        expect.objectContaining({
          model: 'gpt-4o-mini',
          messages: [
            {
              role: 'user',
              content: 'Summarize: Long email content here',
            },
          ],
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer sk-test-key',
          }),
        })
      )
    })

    it('should support custom AGY baseUrl and customHeaders with template resolution', async () => {
      const mockPost = vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          choices: [
            {
              message: {
                content: 'AGY custom model response',
              },
            },
          ],
        },
      })

      const node: WorkflowNode = {
        id: 'ai-gen-custom',
        type: 'action-ai',
        data: {
          label: 'AGY Custom AI',
          config: {
            baseUrl: 'http://localhost:8080/v1',
            model: 'agy-reasoner-v1',
            systemPrompt: 'You are {{botName}}',
            prompt: 'Process {{item}}',
            outputVariable: 'agy_result',
            customHeaders: {
              'X-AGY-Token': 'agy-secret-{{token}}',
            },
          } as AiGenerateActionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: {
          botName: 'AtomatonBot',
          item: 'task-42',
          token: '12345',
        },
        results: {},
      }

      const result = await executeAiGenerateAction(node, context)
      expect(result.success).toBe(true)
      expect(result.extractedVariables?.agy_result).toBe(
        'AGY custom model response'
      )
      expect(mockPost).toHaveBeenCalledWith(
        'http://localhost:8080/v1/chat/completions',
        expect.objectContaining({
          model: 'agy-reasoner-v1',
          messages: [
            { role: 'system', content: 'You are AtomatonBot' },
            { role: 'user', content: 'Process task-42' },
          ],
        }),
        expect.objectContaining({
          headers: expect.objectContaining({
            'X-AGY-Token': 'agy-secret-12345',
          }),
        })
      )
    })

    it('should parse JSON output when responseFormat is json', async () => {
      vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          choices: [
            {
              message: {
                content: '{"sentiment": "positive", "score": 95}',
              },
            },
          ],
        },
      })

      const node: WorkflowNode = {
        id: 'ai-gen-json',
        type: 'action-ai',
        data: {
          label: 'AI JSON',
          config: {
            prompt: 'Analyze sentiment',
            responseFormat: 'json',
            outputVariable: 'parsed_data',
          } as AiGenerateActionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: {},
        results: {},
      }

      const result = await executeAiGenerateAction(node, context)
      expect(result.success).toBe(true)
      expect(result.extractedVariables?.parsed_data).toEqual({
        sentiment: 'positive',
        score: 95,
      })
    })

    it('should retry on 500 error and succeed on second attempt', async () => {
      vi.useFakeTimers()
      const mockPost = vi
        .mocked(axios.post)
        .mockRejectedValueOnce({
          isAxiosError: true,
          response: { status: 500, data: 'Internal Server Error' },
        })
        .mockResolvedValueOnce({
          status: 200,
          data: {
            choices: [{ message: { content: 'Success after retry' } }],
          },
        })

      const node: WorkflowNode = {
        id: 'ai-gen-retry',
        type: 'action-ai',
        data: {
          label: 'AI Generate',
          config: {
            prompt: 'Test retry',
            outputVariable: 'retry_output',
          } as AiGenerateActionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: {},
        results: {},
      }

      const promise = executeAiGenerateAction(node, context)
      await vi.advanceTimersByTimeAsync(1500)
      const result = await promise

      expect(result.success).toBe(true)
      expect(result.extractedVariables?.retry_output).toBe(
        'Success after retry'
      )
      expect(mockPost).toHaveBeenCalledTimes(2)
      vi.useRealTimers()
    })
  })

  describe('executeAiCondition', () => {
    it('should fail if inputText or criteria is missing', async () => {
      const node: WorkflowNode = {
        id: 'ai-cond-1',
        type: 'condition-ai',
        data: {
          label: 'AI Condition',
          config: {
            inputText: 'Some text',
          } as AiConditionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: {},
        results: {},
      }

      const result = await executeAiCondition(node, context)
      expect(result.success).toBe(false)
      expect(result.message).toContain('criteria is missing')
    })

    it('should evaluate true and extract reasoning variable with markdown stripped', async () => {
      vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          choices: [
            {
              message: {
                content:
                  '```json\n{"result": true, "reason": "Customer requests immediate server restart"}\n```',
              },
            },
          ],
        },
      })

      const node: WorkflowNode = {
        id: 'ai-cond-2',
        type: 'condition-ai',
        data: {
          label: 'AI Condition',
          config: {
            inputText: 'Server down! Restart immediately please.',
            criteria: 'Is this an urgent server incident?',
            reasoningVariable: 'ai_reason',
          } as AiConditionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: {},
        results: {},
      }

      const result = await executeAiCondition(node, context)
      expect(result.success).toBe(true)
      expect(result.data?.result).toBe(true)
      expect(result.data?.reason).toBe(
        'Customer requests immediate server restart'
      )
      expect(result.extractedVariables?.ai_reason).toBe(
        'Customer requests immediate server restart'
      )
    })

    it('should evaluate false when criteria is not met', async () => {
      vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          choices: [
            {
              message: {
                content:
                  '{"result": false, "reason": "General billing question, not a bug"}',
              },
            },
          ],
        },
      })

      const node: WorkflowNode = {
        id: 'ai-cond-false',
        type: 'condition-ai',
        data: {
          label: 'AI Condition',
          config: {
            inputText: 'Where can I see my monthly invoice receipt?',
            criteria: 'Does the message report a technical bug?',
          } as AiConditionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-1',
        data: {},
        results: {},
      }

      const result = await executeAiCondition(node, context)
      expect(result.success).toBe(true)
      expect(result.data?.result).toBe(false)
    })
  })

  describe('Workflow Integration with AI Nodes', () => {
    it('should execute action-ai and pass generated variable to downstream node', async () => {
      vi.mocked(axios.post)
        .mockResolvedValueOnce({
          status: 200,
          data: {
            choices: [
              {
                message: { content: 'Urgent notice summarized' },
              },
            ],
          },
        })
        .mockResolvedValueOnce({
          status: 200,
          data: { message_id: 'discord-msg-123' },
        })

      const uiConfig: UIConfig = {
        nodes: [
          {
            id: 'trig-node',
            type: 'trigger-webhook',
            data: { label: 'Webhook', config: {} },
          },
          {
            id: 'ai-gen-node',
            type: 'action-ai',
            data: {
              label: 'AI Summarize',
              config: {
                prompt: 'Summarize: {{payload.body}}',
                outputVariable: 'ai_summary',
              } as AiGenerateActionConfig,
            },
          },
          {
            id: 'discord-node',
            type: 'action',
            data: {
              label: 'Discord Send',
              config: {
                webhookUrl: 'https://discord.com/api/webhooks/test',
                content: 'Summary: {{ai_summary}}',
              },
            },
          },
        ],
        edges: [
          { id: 'e1', source: 'trig-node', target: 'ai-gen-node' },
          { id: 'e2', source: 'ai-gen-node', target: 'discord-node' },
        ],
      }

      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-ai-flow',
        data: {
          payload: { body: 'Disk usage reached 98%' },
        },
        results: {},
      }

      const logs = await executeWorkflow(context, uiConfig)
      expect(logs).toBeDefined()
      expect(logs?.length).toBe(2)
      expect(logs?.[0]?.status).toBe('SUCCESS')
      expect(logs?.[1]?.status).toBe('SUCCESS')

      expect(axios.post).toHaveBeenLastCalledWith(
        'https://discord.com/api/webhooks/test',
        {
          content: 'Summary: Urgent notice summarized',
        }
      )
    })

    it('should branch down true handle when condition-ai evaluates true', async () => {
      vi.mocked(axios.post)
        .mockResolvedValueOnce({
          status: 200,
          data: {
            choices: [
              {
                message: {
                  content: '{"result": true, "reason": "Refund requested"}',
                },
              },
            ],
          },
        })
        .mockResolvedValueOnce({
          status: 200,
          data: { ok: true },
        })

      const uiConfig: UIConfig = {
        nodes: [
          {
            id: 'trig-node',
            type: 'trigger-webhook',
            data: { label: 'Webhook', config: {} },
          },
          {
            id: 'ai-cond-node',
            type: 'condition-ai',
            data: {
              label: 'Is Refund Request',
              config: {
                inputText: '{{message}}',
                criteria: 'Is this requesting a refund?',
              } as AiConditionConfig,
            },
          },
          {
            id: 'refund-action',
            type: 'action',
            data: {
              label: 'Refund Alert',
              config: {
                webhookUrl: 'https://discord.com/api/webhooks/refund',
                content: 'Refund branch reached',
              },
            },
          },
          {
            id: 'normal-action',
            type: 'action',
            data: {
              label: 'Normal Alert',
              config: {
                webhookUrl: 'https://discord.com/api/webhooks/normal',
                content: 'Normal branch reached',
              },
            },
          },
        ],
        edges: [
          { id: 'e1', source: 'trig-node', target: 'ai-cond-node' },
          {
            id: 'e-true',
            source: 'ai-cond-node',
            target: 'refund-action',
            sourceHandle: 'true',
          },
          {
            id: 'e-false',
            source: 'ai-cond-node',
            target: 'normal-action',
            sourceHandle: 'false',
          },
        ],
      }

      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-ai-cond-flow',
        data: {
          message: 'I want my money back please',
        },
        results: {},
      }

      const logs = await executeWorkflow(context, uiConfig)
      expect(logs).toBeDefined()
      // ai-cond-node then refund-action only
      expect(logs?.length).toBe(2)
      expect(logs?.[0]?.actionId).toBe('ai-cond-node')
      expect(logs?.[1]?.actionId).toBe('refund-action')
    })

    it('should use saved AI_API account credentials and allow node model override', async () => {
      vi.mocked(prisma.account.findUnique).mockResolvedValueOnce({
        id: 'acc-ai-1',
        userId: 'user-1',
        type: 'AI_API',
        credentials: {
          name: 'Gemini Key',
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          defaultModel: 'gemini-2.5-flash',
          apiKey: 'enc:my-secret-gemini-key',
        },
        created_at: new Date(),
        updated_at: new Date(),
      } as never)

      const mockPost = vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          choices: [{ message: { content: 'Gemini response' } }],
        },
      })

      const node: WorkflowNode = {
        id: 'ai-gen-acc',
        type: 'action-ai',
        data: {
          label: 'AI Account Node',
          config: {
            accountId: 'acc-ai-1',
            model: 'gemini-2.5-pro',
            prompt: 'Hello from saved account',
            outputVariable: 'reply',
          } as AiGenerateActionConfig,
        },
      }
      const context: WorkflowContext = {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-acc',
        data: {},
        results: {},
      }

      const result = await executeAiGenerateAction(node, context)
      expect(result.success).toBe(true)
      expect(result.extractedVariables?.reply).toBe('Gemini response')
      expect(mockPost).toHaveBeenCalledWith(
        'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
        expect.objectContaining({ model: 'gemini-2.5-pro' }),
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer my-secret-gemini-key',
          }),
        })
      )
    })

    it('should fail explicitly when selected AI_API account is missing or wrong type', async () => {
      vi.mocked(prisma.account.findUnique).mockResolvedValueOnce({
        id: 'acc-imap-1',
        userId: 'user-1',
        type: 'NAVER_IMAP',
        credentials: { username: 'me@naver.com' },
        created_at: new Date(),
        updated_at: new Date(),
      } as never)

      const node: WorkflowNode = {
        id: 'ai-cond-bad-acc',
        type: 'condition-ai',
        data: {
          label: 'Bad Account',
          config: {
            accountId: 'acc-imap-1',
            inputText: 'hello',
            criteria: 'is greeting?',
          } as AiConditionConfig,
        },
      }
      const result = await executeAiCondition(node, {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-bad-acc',
        data: {},
        results: {},
      })
      expect(result.success).toBe(false)
      expect(result.message).toContain('AI_API')
      expect(axios.post).not.toHaveBeenCalled()
    })
  })

  describe('AI Condition Decision Models (predicate / choice / score)', () => {
    it('should evaluate predicate via OpenAI Decisions API (gpt-6-luna) using threshold', async () => {
      const mockPost = vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          answers: [
            {
              name: 'decision',
              type: 'predicate',
              probability: 0.84,
            },
          ],
        },
      })

      const node: WorkflowNode = {
        id: 'dec-pred-1',
        type: 'condition-ai',
        data: {
          label: 'OpenAI Decision Predicate',
          config: {
            model: 'gpt-6-luna',
            apiKey: 'sk-openai-test',
            decisionType: 'predicate',
            threshold: 0.8,
            inputText: 'Screen arrived cracked and dead.',
            criteria: 'Is the customer reporting physical damage?',
            outputVariable: 'is_damaged',
            reasoningVariable: 'damage_reason',
          } as AiConditionConfig,
        },
      }

      const result = await executeAiCondition(node, {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-dec-1',
        data: {},
        results: {},
      })

      expect(result.success).toBe(true)
      expect(result.data?.result).toBe(true)
      expect(result.data?.branchHandle).toBe('true')
      expect(result.data?.probability).toBe(0.84)
      expect(result.data?.protocol).toBe('openai-decisions')
      expect(result.extractedVariables?.is_damaged).toBe(true)
      expect(result.extractedVariables?.damage_reason).toContain('0.840')
      expect(mockPost).toHaveBeenCalledWith(
        'https://api.openai.com/v1/decisions',
        {
          model: 'gpt-6-luna',
          input: 'Screen arrived cracked and dead.',
          questions: [
            {
              name: 'decision',
              type: 'predicate',
              instructions: 'Is the customer reporting physical damage?',
            },
          ],
        },
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer sk-openai-test',
          }),
        })
      )
    })

    it('should route Gemini OpenAI-compat accounts to v1beta/decisions for gemini-decision-2 with noul', async () => {
      vi.mocked(prisma.account.findUnique).mockResolvedValueOnce({
        id: 'acc-gemini-1',
        userId: 'user-1',
        type: 'AI_API',
        credentials: {
          name: 'Gemini Key',
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          defaultModel: 'gemini-2.5-flash',
          apiKey: 'enc:gemini-secret',
        },
        created_at: new Date(),
        updated_at: new Date(),
      } as never)

      const mockPost = vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          answers: {
            decision: {
              type: 'noul',
              noul: 0.35,
              confidence: 0.91,
            },
          },
        },
      })

      const node: WorkflowNode = {
        id: 'dec-gemini-1',
        type: 'condition-ai',
        data: {
          label: 'Gemini Noul',
          config: {
            accountId: 'acc-gemini-1',
            model: 'gemini-decision-2',
            decisionType: 'predicate',
            threshold: 0.7,
            inputText: 'Just asking about shipping hours.',
            criteria: 'Does this need urgent engineering escalation?',
          } as AiConditionConfig,
        },
      }

      const result = await executeAiCondition(node, {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-gemini-dec',
        data: {},
        results: {},
      })

      expect(result.success).toBe(true)
      expect(result.data?.result).toBe(false)
      expect(result.data?.branchHandle).toBe('false')
      expect(result.data?.probability).toBe(0.35)
      expect(result.data?.protocol).toBe('gemini-decisions')
      expect(mockPost).toHaveBeenCalledWith(
        'https://generativelanguage.googleapis.com/v1beta/decisions',
        {
          model: 'gemini-decision-2',
          input: 'Just asking about shipping hours.',
          questions: {
            decision: {
              type: 'noul',
              instructions: 'Does this need urgent engineering escalation?',
            },
          },
        },
        expect.objectContaining({
          headers: expect.objectContaining({
            'x-goog-api-key': 'gemini-secret',
          }),
        })
      )
    })

    it('should evaluate choice mode on TypeSafe SystemOne (jev-latest) and route workflow to selected choice handle', async () => {
      const mockPost = vi
        .mocked(axios.post)
        .mockResolvedValueOnce({
          status: 200,
          data: {
            answers: {
              decision: {
                type: 'choice',
                choice: 'billing',
                probabilities: { billing: 0.93, technical: 0.07 },
                confidence: 0.91,
              },
            },
          },
        })
        .mockResolvedValueOnce({ status: 200, data: {} })

      const uiConfig: UIConfig = {
        nodes: [
          {
            id: 'trig-1',
            type: 'trigger-webhook',
            data: { label: 'Webhook', config: {} },
          },
          {
            id: 'dec-choice',
            type: 'condition-ai',
            data: {
              label: 'Route Inquiry',
              config: {
                model: 'jev-latest',
                apiKey: 'ts-key',
                decisionType: 'choice',
                inputText: '{{body}}',
                criteria: 'Classify inquiry department.',
                choices: [
                  { value: 'billing', description: 'Invoices and refunds' },
                  { value: 'technical', description: 'Bugs and crashes' },
                ],
                outputVariable: 'dept',
              } as AiConditionConfig,
            },
          },
          {
            id: 'discord-billing',
            type: 'action',
            data: {
              label: 'Billing Channel',
              config: {
                webhookUrl: 'https://discord.com/api/webhooks/billing',
                content: 'Routed to {{dept}}',
              },
            },
          },
          {
            id: 'discord-tech',
            type: 'action',
            data: {
              label: 'Tech Channel',
              config: {
                webhookUrl: 'https://discord.com/api/webhooks/tech',
                content: 'Tech alert',
              },
            },
          },
        ],
        edges: [
          { id: 'e1', source: 'trig-1', target: 'dec-choice' },
          {
            id: 'e2',
            source: 'dec-choice',
            sourceHandle: 'billing',
            target: 'discord-billing',
          },
          {
            id: 'e3',
            source: 'dec-choice',
            sourceHandle: 'technical',
            target: 'discord-tech',
          },
        ],
      }

      const logs = await executeWorkflow(
        {
          triggerId: 't-1',
          workflowId: 'wf-choice',
          executionId: 'exec-choice',
          data: { body: 'Please refund my double invoice charge.' },
          results: {},
        },
        uiConfig
      )

      expect(mockPost).toHaveBeenNthCalledWith(
        1,
        'https://api.typesafe.ai/v1/systemone',
        {
          model: 'jev-latest',
          state: 'Please refund my double invoice charge.',
          questions: {
            decision: {
              type: 'choice',
              instructions: 'Classify inquiry department.',
              criteria: {
                billing: 'Invoices and refunds',
                technical: 'Bugs and crashes',
              },
            },
          },
        },
        expect.anything()
      )
      expect(mockPost).toHaveBeenCalledTimes(2)
      expect(mockPost).toHaveBeenNthCalledWith(
        2,
        'https://discord.com/api/webhooks/billing',
        expect.objectContaining({ content: 'Routed to billing' })
      )
      expect(logs?.map((l) => l.actionId)).toEqual([
        'dec-choice',
        'discord-billing',
      ])
    })

    it('should evaluate score mode on OpenRouter Decisions (liquid/d1.2) and compare against threshold', async () => {
      const mockPost = vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          answers: {
            decision: {
              type: 'score',
              expected_score: 2.4,
              probabilities: { '0': 0.02, '1': 0.14, '2': 0.84 },
              confidence: 0.88,
            },
          },
        },
      })

      const node: WorkflowNode = {
        id: 'dec-score-1',
        type: 'condition-ai',
        data: {
          label: 'Severity Score',
          config: {
            model: 'liquid/d1.2',
            apiKey: 'or-key',
            decisionType: 'score',
            scoreLevels: ['Minor glitch', 'Degraded feature', 'Total outage'],
            scoreOperator: 'gte',
            threshold: 2,
            inputText: 'Production login endpoint returns 500 for everyone.',
            criteria: 'Rate incident severity.',
            outputVariable: 'severity_score',
          } as AiConditionConfig,
        },
      }

      const result = await executeAiCondition(node, {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-score',
        data: {},
        results: {},
      })

      expect(result.success).toBe(true)
      expect(result.data?.result).toBe(true)
      expect(result.data?.score).toBe(2.4)
      expect(result.data?.level).toBe('Total outage')
      expect(result.data?.protocol).toBe('openrouter-decisions')
      expect(result.extractedVariables?.severity_score).toBe(2.4)
      expect(mockPost).toHaveBeenCalledWith(
        'https://openrouter.ai/api/v1/decisions',
        expect.objectContaining({
          model: 'liquid/d1.2',
          questions: {
            decision: {
              type: 'score',
              instructions: 'Rate incident severity.',
              criteria: ['Minor glitch', 'Degraded feature', 'Total outage'],
            },
          },
        }),
        expect.anything()
      )
    })

    it('should evaluate choice and score via standard chat-completions LLM fallback', async () => {
      vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          choices: [
            {
              message: {
                content:
                  '{"choice": "urgent", "confidence": 0.92, "reason": "Outage keyword detected"}',
              },
            },
          ],
        },
      })

      const node: WorkflowNode = {
        id: 'dec-llm-choice',
        type: 'condition-ai',
        data: {
          label: 'LLM Choice Binary',
          config: {
            model: 'gpt-4o-mini',
            apiKey: 'sk-test',
            decisionType: 'choice',
            choiceRoutingMode: 'binary',
            passChoices: ['urgent'],
            choices: [{ value: 'urgent' }, { value: 'normal' }],
            inputText: 'Everything is down!',
            criteria: 'Classify urgency',
          } as AiConditionConfig,
        },
      }

      const result = await executeAiCondition(node, {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-llm-choice',
        data: {},
        results: {},
      })

      expect(result.success).toBe(true)
      expect(result.data?.choice).toBe('urgent')
      expect(result.data?.result).toBe(true)
      expect(result.data?.branchHandle).toBe('true')
      expect(result.data?.protocol).toBe('chat-completions')
    })
  })

  describe('executeAiDecisionAction (Multi-Question Batch Block)', () => {
    it('should evaluate multiple predicate, choice, and score questions in one pass and store each into its own variable', async () => {
      const mockPost = vi.mocked(axios.post).mockResolvedValueOnce({
        status: 200,
        data: {
          answers: [
            { name: 'q_0', type: 'predicate', probability: 0.91 },
            {
              name: 'q_1',
              type: 'choice',
              selected: 'shipping',
              confidence: 0.96,
            },
            {
              name: 'q_2',
              type: 'score',
              score: 2.3,
              level: 'Critical',
            },
          ],
        },
      })

      const node: WorkflowNode = {
        id: 'ai-dec-1',
        type: 'action-ai-decision',
        data: {
          label: 'Batch Triage',
          config: {
            model: 'gpt-6-luna',
            apiKey: 'sk-openai-key',
            inputText:
              'Order {{orderId}} has not arrived and event is tomorrow!',
            questions: [
              {
                id: '1',
                variableName: 'is_urgent',
                decisionType: 'predicate',
                criteria: 'Does the customer need an urgent response today?',
                threshold: 0.8,
              },
              {
                id: '2',
                variableName: 'department',
                decisionType: 'choice',
                criteria: 'Select department',
                choices: [
                  { value: 'shipping', description: 'Delivery delays' },
                  { value: 'billing', description: 'Payment issues' },
                ],
              },
              {
                id: '3',
                variableName: 'severity_score',
                decisionType: 'score',
                criteria: 'Rate severity',
                scoreLevels: ['Low', 'Normal', 'Critical'],
              },
            ],
          } as AiDecisionActionConfig,
        },
      }

      const result = await executeAiDecisionAction(node, {
        triggerId: 'trig-1',
        workflowId: 'wf-1',
        executionId: 'exec-batch',
        data: { orderId: '#991' },
        results: {},
      })

      expect(result.success).toBe(true)
      expect(mockPost).toHaveBeenCalledTimes(1)
      expect(mockPost).toHaveBeenCalledWith(
        'https://api.openai.com/v1/decisions',
        {
          model: 'gpt-6-luna',
          input: 'Order #991 has not arrived and event is tomorrow!',
          questions: [
            {
              name: 'q_0',
              type: 'predicate',
              instructions: 'Does the customer need an urgent response today?',
            },
            {
              name: 'q_1',
              type: 'choice',
              instructions:
                'Select department\n\nChoices:\n- shipping: Delivery delays\n- billing: Payment issues',
              choices: ['shipping', 'billing'],
            },
            {
              name: 'q_2',
              type: 'score',
              instructions: 'Rate severity',
              levels: ['Low', 'Normal', 'Critical'],
            },
          ],
        },
        expect.anything()
      )
      expect(result.extractedVariables).toEqual({
        is_urgent: true,
        is_urgent_probability: 0.91,
        department: 'shipping',
        department_confidence: 0.96,
        severity_score: 2.3,
        severity_score_level: 'Critical',
      })
    })

    it('should batch evaluate mixed questions via Chat Completions LLM fallback and pass variables downstream', async () => {
      const mockPost = vi
        .mocked(axios.post)
        .mockResolvedValueOnce({
          status: 200,
          data: {
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    answers: {
                      q_0: { probability: 0.88, reason: 'Refund requested' },
                      q_1: { choice: 'refund', confidence: 0.94 },
                    },
                  }),
                },
              },
            ],
          },
        })
        .mockResolvedValueOnce({ status: 200, data: {} })

      const uiConfig: UIConfig = {
        nodes: [
          {
            id: 'trig-1',
            type: 'trigger-webhook',
            data: { label: 'Webhook', config: {} },
          },
          {
            id: 'dec-action',
            type: 'action-ai-decision',
            data: {
              label: 'Classify Ticket',
              config: {
                model: 'gpt-4o-mini',
                apiKey: 'sk-llm',
                inputText: '{{body}}',
                questions: [
                  {
                    id: '1',
                    variableName: 'needs_refund',
                    decisionType: 'predicate',
                    criteria: 'Is customer asking for a refund?',
                    threshold: 0.7,
                  },
                  {
                    id: '2',
                    variableName: 'ticket_type',
                    decisionType: 'choice',
                    criteria: 'Ticket type',
                    choices: [{ value: 'refund' }, { value: 'question' }],
                  },
                ],
              } as AiDecisionActionConfig,
            },
          },
          {
            id: 'discord-1',
            type: 'action',
            data: {
              label: 'Notify',
              config: {
                webhookUrl: 'https://discord.com/api/webhooks/notify',
                content:
                  'type={{ticket_type}}, refund={{needs_refund}}, p={{needs_refund_probability}}',
              },
            },
          },
        ],
        edges: [
          { id: 'e1', source: 'trig-1', target: 'dec-action' },
          { id: 'e2', source: 'dec-action', target: 'discord-1' },
        ],
      }

      const logs = await executeWorkflow(
        {
          triggerId: 't-1',
          workflowId: 'wf-batch',
          executionId: 'exec-wf-batch',
          data: { body: 'I want a refund please.' },
          results: {},
        },
        uiConfig
      )

      expect(mockPost).toHaveBeenCalledTimes(2)
      expect(mockPost).toHaveBeenNthCalledWith(
        2,
        'https://discord.com/api/webhooks/notify',
        expect.objectContaining({
          content: 'type=refund, refund=true, p=0.88',
        })
      )
      expect(logs?.map((l) => l.actionId)).toEqual(['dec-action', 'discord-1'])
    })

    it('should reject duplicate variableName across questions in action-ai-decision', async () => {
      const node: WorkflowNode = {
        id: 'ai-dec-dup',
        type: 'action-ai-decision',
        data: {
          label: 'Duplicate Vars',
          config: {
            inputText: 'hello',
            questions: [
              {
                id: '1',
                variableName: 'same_var',
                decisionType: 'predicate',
                criteria: 'q1',
              },
              {
                id: '2',
                variableName: 'same_var',
                decisionType: 'predicate',
                criteria: 'q2',
              },
            ],
          } as AiDecisionActionConfig,
        },
      }
      const res = await executeAiDecisionAction(node, {
        triggerId: 't',
        workflowId: 'w',
        executionId: 'e',
        data: {},
        results: {},
      })
      expect(res.success).toBe(false)
      expect(res.message).toContain('Duplicate variableName')
      expect(axios.post).not.toHaveBeenCalled()
    })
  })
})
