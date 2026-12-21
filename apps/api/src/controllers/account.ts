import { Request, Response } from 'express'
import prisma, { Prisma } from '@atomaton/db'
import { encrypt } from '@atomaton/db/crypto'
import { startImapPolling, stopImapPolling } from '../services/imapPolling'

export type SupportedAccountType = 'NAVER_IMAP' | 'NOTION' | 'AI_API'

interface StoredAccountCredentials {
  name?: string
  // NAVER_IMAP
  username?: string
  password?: string
  host?: string
  port?: number
  tls?: boolean
  pollingIntervalMin?: number
  // NOTION
  token?: string
  accessToken?: string
  // AI_API
  provider?: string
  baseUrl?: string
  apiKey?: string
  defaultModel?: string
}

interface AccountRequestBody {
  type?: string
  name?: string
  config?: StoredAccountCredentials
}

const MASKED_SECRET = 'ENCRYPTED'
const SUPPORTED_TYPES = new Set<string>(['NAVER_IMAP', 'NOTION', 'AI_API'])

const isNonEmptySecret = (value?: string): value is string =>
  typeof value === 'string' && value.trim() !== '' && value !== MASKED_SECRET

const sanitizeAccount = (account: {
  id: string
  userId: string
  type: string
  credentials: Prisma.JsonValue
  created_at: Date
  updated_at: Date
}) => {
  const raw = (account.credentials || {}) as StoredAccountCredentials
  const name = typeof raw.name === 'string' ? raw.name : ''
  const safeCredentials: Record<string, unknown> = { ...raw }

  if (account.type === 'NAVER_IMAP') {
    const hasPassword = Boolean(raw.password)
    if (hasPassword) safeCredentials.password = MASKED_SECRET
    safeCredentials.hasPassword = hasPassword
  } else if (account.type === 'NOTION') {
    const hasToken = Boolean(raw.token || raw.accessToken)
    if (raw.token) safeCredentials.token = MASKED_SECRET
    if (raw.accessToken) safeCredentials.accessToken = MASKED_SECRET
    safeCredentials.hasToken = hasToken
  } else if (account.type === 'AI_API') {
    const hasApiKey = Boolean(raw.apiKey)
    if (hasApiKey) safeCredentials.apiKey = MASKED_SECRET
    safeCredentials.hasApiKey = hasApiKey
  }

  return {
    ...account,
    name,
    credentials: safeCredentials,
  }
}

const buildStoredCredentials = (
  type: string,
  name: string | undefined,
  incoming: StoredAccountCredentials,
  existing?: StoredAccountCredentials
): StoredAccountCredentials => {
  const resolvedName =
    typeof name === 'string' ? name.trim() : existing?.name || ''

  if (type === 'NAVER_IMAP') {
    const result: StoredAccountCredentials = {
      name: resolvedName,
      username: (incoming.username ?? existing?.username ?? '').trim(),
      host: (incoming.host ?? existing?.host ?? 'imap.naver.com').trim(),
      port:
        typeof incoming.port === 'number' && Number.isFinite(incoming.port)
          ? incoming.port
          : existing?.port || 993,
      ...(incoming.tls !== undefined
        ? { tls: incoming.tls }
        : existing?.tls !== undefined
          ? { tls: existing.tls }
          : {}),
      ...(incoming.pollingIntervalMin !== undefined
        ? { pollingIntervalMin: incoming.pollingIntervalMin }
        : existing?.pollingIntervalMin !== undefined
          ? { pollingIntervalMin: existing.pollingIntervalMin }
          : {}),
    }

    if (isNonEmptySecret(incoming.password)) {
      result.password = encrypt(incoming.password.trim())
    } else if (existing?.password) {
      result.password = existing.password
    }
    return result
  }

  if (type === 'NOTION') {
    const result: StoredAccountCredentials = {
      name: resolvedName,
    }
    const incomingToken = incoming.token ?? incoming.accessToken
    if (isNonEmptySecret(incomingToken)) {
      result.token = encrypt(incomingToken.trim())
    } else if (existing?.token || existing?.accessToken) {
      result.token = existing.token || existing.accessToken
    }
    return result
  }

  // AI_API
  const result: StoredAccountCredentials = {
    name: resolvedName,
    provider: (incoming.provider ?? existing?.provider ?? 'custom').trim(),
    baseUrl: (incoming.baseUrl ?? existing?.baseUrl ?? '').trim(),
    defaultModel: (
      incoming.defaultModel ??
      existing?.defaultModel ??
      ''
    ).trim(),
  }
  if (isNonEmptySecret(incoming.apiKey)) {
    result.apiKey = encrypt(incoming.apiKey.trim())
  } else if (incoming.apiKey === '') {
    // Explicitly cleared by user (e.g., local unauthenticated endpoint)
    delete result.apiKey
  } else if (existing?.apiKey) {
    result.apiKey = existing.apiKey
  }
  return result
}

export const createAccount = async (req: Request, res: Response) => {
  const { type, name, config } = req.body as AccountRequestBody
  const userId = req.userId

  if (!userId) {
    return res.status(401).json({ message: 'Unauthorized' })
  }
  if (!type || !config) {
    return res
      .status(400)
      .json({ message: 'Account type and configuration are required' })
  }
  if (!SUPPORTED_TYPES.has(type)) {
    return res
      .status(400)
      .json({ message: `Unsupported account type: ${type}` })
  }

  if (
    type === 'NAVER_IMAP' &&
    (!config.username?.trim() || !isNonEmptySecret(config.password))
  ) {
    return res
      .status(400)
      .json({ message: 'Email address and password are required' })
  }
  if (
    type === 'NOTION' &&
    !isNonEmptySecret(config.token ?? config.accessToken)
  ) {
    return res
      .status(400)
      .json({ message: 'Notion integration token is required' })
  }
  if (type === 'AI_API' && !config.baseUrl?.trim()) {
    return res
      .status(400)
      .json({ message: 'API Base URL is required for AI API account' })
  }

  const credentials = buildStoredCredentials(type, name ?? config.name, config)

  try {
    const account = await prisma.account.create({
      data: {
        userId,
        type,
        credentials: credentials as unknown as Prisma.InputJsonValue,
      },
    })
    res.status(201).json(sanitizeAccount(account))
  } catch (error: unknown) {
    console.error('Error creating account:', error)
    res.status(500).json({ message: 'Internal server error' })
  }
}

export const getAccounts = async (req: Request, res: Response) => {
  const userId = req.userId
  if (!userId) return res.status(401).json({ message: 'Unauthorized' })

  const typeFilter =
    typeof req.query.type === 'string' && req.query.type.trim() !== ''
      ? req.query.type.trim()
      : undefined

  try {
    const accounts = await prisma.account.findMany({
      where: typeFilter ? { userId, type: typeFilter } : { userId },
    })
    res.status(200).json(accounts.map(sanitizeAccount))
  } catch (error: unknown) {
    console.error('Error fetching accounts:', error)
    res.status(500).json({ message: 'Internal server error' })
  }
}

export const getAccountById = async (req: Request, res: Response) => {
  const { id } = req.params
  const userId = req.userId
  if (!userId) return res.status(401).json({ message: 'Unauthorized' })

  try {
    const account = await prisma.account.findUnique({ where: { id, userId } })
    if (!account) return res.status(404).json({ message: 'Account not found' })

    res.status(200).json(sanitizeAccount(account))
  } catch (error: unknown) {
    console.error('Error fetching account:', error)
    res.status(500).json({ message: 'Internal server error' })
  }
}

export const updateAccount = async (req: Request, res: Response) => {
  const { id } = req.params
  const { type, name, config } = req.body as AccountRequestBody
  const userId = req.userId
  if (!userId) return res.status(401).json({ message: 'Unauthorized' })

  try {
    const existingAccount = await prisma.account.findUnique({
      where: { id, userId },
    })
    if (!existingAccount) {
      return res.status(404).json({ message: 'Account not found' })
    }

    const nextType = type || existingAccount.type
    if (!SUPPORTED_TYPES.has(nextType)) {
      return res
        .status(400)
        .json({ message: `Unsupported account type: ${nextType}` })
    }

    const existingCredentials =
      (existingAccount.credentials as unknown as StoredAccountCredentials) || {}
    const nextCredentials = buildStoredCredentials(
      nextType,
      name ?? config?.name,
      config || {},
      existingCredentials
    )

    if (nextType === 'AI_API' && !nextCredentials.baseUrl?.trim()) {
      return res
        .status(400)
        .json({ message: 'API Base URL is required for AI API account' })
    }

    const account = await prisma.account.update({
      where: { id, userId },
      data: {
        type: nextType,
        credentials: nextCredentials as unknown as Prisma.InputJsonValue,
      },
    })

    if (account.type === 'NAVER_IMAP' && config?.pollingIntervalMin) {
      stopImapPolling(account.id)
      startImapPolling(account.id, config.pollingIntervalMin)
    }
    res.status(200).json(sanitizeAccount(account))
  } catch (error: unknown) {
    console.error('Error updating account:', error)
    res.status(500).json({ message: 'Internal server error' })
  }
}

export const deleteAccount = async (req: Request, res: Response) => {
  const { id } = req.params
  const userId = req.userId
  if (!userId) return res.status(401).json({ message: 'Unauthorized' })

  try {
    await prisma.account.delete({ where: { id, userId } })
    stopImapPolling(id)
    res.status(204).send()
  } catch (error: unknown) {
    console.error('Error deleting account:', error)
    res.status(500).json({ message: 'Internal server error' })
  }
}
