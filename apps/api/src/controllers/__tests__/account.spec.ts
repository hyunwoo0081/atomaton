import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Request, Response } from 'express'
import prisma from '@atomaton/db'
import {
  createAccount,
  getAccounts,
  updateAccount,
  deleteAccount,
} from '../account'

vi.mock('@atomaton/db', () => ({
  default: {
    account: {
      create: vi.fn(),
      findMany: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
  Prisma: {},
}))

vi.mock('@atomaton/db/crypto', () => ({
  encrypt: vi.fn((val: string) => `enc:${val}`),
}))

vi.mock('../../services/imapPolling', () => ({
  startImapPolling: vi.fn(),
  stopImapPolling: vi.fn(),
}))

const createMockRes = () => {
  const res: Partial<Response> = {}
  res.status = vi.fn().mockReturnValue(res)
  res.json = vi.fn().mockReturnValue(res)
  res.send = vi.fn().mockReturnValue(res)
  return res as Response
}

describe('Account Controller', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('encrypts AI_API key, stores name, and masks secret in response', async () => {
    const now = new Date()
    vi.mocked(prisma.account.create).mockImplementationOnce((async ({
      data,
    }: {
      data: Record<string, unknown>
    }) => ({
      id: 'acc-1',
      userId: data.userId,
      type: data.type,
      credentials: data.credentials,
      created_at: now,
      updated_at: now,
    })) as never)

    const req = {
      userId: 'user-1',
      body: {
        type: 'AI_API',
        name: 'My Gemini Key',
        config: {
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          apiKey: 'raw-api-key',
          defaultModel: 'gemini-2.5-flash',
        },
      },
    } as unknown as Request
    const res = createMockRes()

    await createAccount(req, res)

    expect(prisma.account.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        type: 'AI_API',
        credentials: {
          name: 'My Gemini Key',
          provider: 'gemini',
          baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
          defaultModel: 'gemini-2.5-flash',
          apiKey: 'enc:raw-api-key',
        },
      },
    })
    expect(res.status).toHaveBeenCalledWith(201)
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'acc-1',
        name: 'My Gemini Key',
        type: 'AI_API',
        credentials: expect.objectContaining({
          apiKey: 'ENCRYPTED',
          hasApiKey: true,
        }),
      })
    )
  })

  it('encrypts NOTION token and rejects missing AI baseUrl', async () => {
    const badReq = {
      userId: 'user-1',
      body: { type: 'AI_API', name: 'Bad AI', config: { baseUrl: '' } },
    } as unknown as Request
    const badRes = createMockRes()
    await createAccount(badReq, badRes)
    expect(badRes.status).toHaveBeenCalledWith(400)

    const now = new Date()
    vi.mocked(prisma.account.create).mockImplementationOnce((async ({
      data,
    }: {
      data: Record<string, unknown>
    }) => ({
      id: 'acc-notion',
      userId: data.userId,
      type: data.type,
      credentials: data.credentials,
      created_at: now,
      updated_at: now,
    })) as never)
    const notionReq = {
      userId: 'user-1',
      body: {
        type: 'NOTION',
        name: 'Team Notion',
        config: { token: 'secret_abc' },
      },
    } as unknown as Request
    const notionRes = createMockRes()
    await createAccount(notionReq, notionRes)
    expect(prisma.account.create).toHaveBeenCalledWith({
      data: {
        userId: 'user-1',
        type: 'NOTION',
        credentials: { name: 'Team Notion', token: 'enc:secret_abc' },
      },
    })
    expect(notionRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Team Notion',
        credentials: {
          name: 'Team Notion',
          token: 'ENCRYPTED',
          hasToken: true,
        },
      })
    )
  })

  it('filters accounts by type query and masks secrets', async () => {
    const now = new Date()
    vi.mocked(prisma.account.findMany).mockResolvedValueOnce([
      {
        id: 'acc-imap',
        userId: 'user-1',
        type: 'NAVER_IMAP',
        credentials: {
          name: 'Work Mail',
          username: 'work@naver.com',
          password: 'enc:pw',
          host: 'imap.naver.com',
          port: 993,
        },
        created_at: now,
        updated_at: now,
      },
    ] as never)

    const req = {
      userId: 'user-1',
      query: { type: 'NAVER_IMAP' },
    } as unknown as Request
    const res = createMockRes()
    await getAccounts(req, res)

    expect(prisma.account.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', type: 'NAVER_IMAP' },
    })
    expect(res.json).toHaveBeenCalledWith([
      expect.objectContaining({
        name: 'Work Mail',
        credentials: expect.objectContaining({
          password: 'ENCRYPTED',
          hasPassword: true,
        }),
      }),
    ])
  })

  it('preserves existing AI_API key on update when omitted and clears when empty string', async () => {
    const now = new Date()
    const existing = {
      id: 'acc-ai',
      userId: 'user-1',
      type: 'AI_API',
      credentials: {
        name: 'Old Name',
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        defaultModel: 'gpt-4o-mini',
        apiKey: 'enc:saved-key',
      },
      created_at: now,
      updated_at: now,
    }
    vi.mocked(prisma.account.findUnique).mockResolvedValue(existing as never)
    vi.mocked(prisma.account.update).mockImplementation((async ({
      data,
    }: {
      data: Record<string, unknown>
    }) => ({
      ...existing,
      credentials: data.credentials,
    })) as never)

    const keepReq = {
      userId: 'user-1',
      params: { id: 'acc-ai' },
      body: {
        type: 'AI_API',
        name: 'New Name',
        config: {
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          defaultModel: 'gpt-4.1-mini',
        },
      },
    } as unknown as Request
    await updateAccount(keepReq, createMockRes())
    expect(prisma.account.update).toHaveBeenLastCalledWith({
      where: { id: 'acc-ai', userId: 'user-1' },
      data: {
        type: 'AI_API',
        credentials: {
          name: 'New Name',
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          defaultModel: 'gpt-4.1-mini',
          apiKey: 'enc:saved-key',
        },
      },
    })

    const clearReq = {
      userId: 'user-1',
      params: { id: 'acc-ai' },
      body: {
        type: 'AI_API',
        config: { apiKey: '' },
      },
    } as unknown as Request
    await updateAccount(clearReq, createMockRes())
    expect(prisma.account.update).toHaveBeenLastCalledWith({
      where: { id: 'acc-ai', userId: 'user-1' },
      data: {
        type: 'AI_API',
        credentials: {
          name: 'Old Name',
          provider: 'openai',
          baseUrl: 'https://api.openai.com/v1',
          defaultModel: 'gpt-4o-mini',
        },
      },
    })
  })

  it('deletes account cleanly', async () => {
    vi.mocked(prisma.account.delete).mockResolvedValueOnce({} as never)
    const req = {
      userId: 'user-1',
      params: { id: 'acc-1' },
    } as unknown as Request
    const res = createMockRes()
    await deleteAccount(req, res)
    expect(prisma.account.delete).toHaveBeenCalledWith({
      where: { id: 'acc-1', userId: 'user-1' },
    })
    expect(res.status).toHaveBeenCalledWith(204)
  })
})
