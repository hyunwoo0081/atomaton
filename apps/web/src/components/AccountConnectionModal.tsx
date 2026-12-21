import React, { useState, useRef, useEffect } from 'react'
import { Button, Input } from '@atomaton/ui'
import { api } from '../utils/api'
import { useQueryClient } from '@tanstack/react-query'
import {
  AI_PROVIDER_PRESETS,
  type AccountPayloadConfig,
  type AccountResponse,
  type AccountType,
  type AiApiAccountConfig,
  type NaverImapAccountConfig,
  type NotionAccountConfig,
} from '../types/workflow'

interface AccountConnectionModalProps {
  isOpen: boolean
  onClose: () => void
  defaultType?: AccountType
  editingAccount?: AccountResponse | null
}

const getInitialConfig = (
  type: AccountType,
  editingAccount?: AccountResponse | null
): AccountPayloadConfig => {
  if (editingAccount && editingAccount.type === type) {
    if (type === 'NAVER_IMAP') {
      return {
        username: editingAccount.credentials.username || '',
        host: editingAccount.credentials.host || 'imap.naver.com',
        port: editingAccount.credentials.port || 993,
      }
    }
    if (type === 'AI_API') {
      return {
        provider: editingAccount.credentials.provider || 'custom',
        baseUrl: editingAccount.credentials.baseUrl || '',
        defaultModel: editingAccount.credentials.defaultModel || '',
      }
    }
    return {}
  }

  if (type === 'NAVER_IMAP') {
    return { username: '', host: 'imap.naver.com', port: 993 }
  }
  if (type === 'AI_API') {
    return {
      provider: 'openai',
      baseUrl: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
    }
  }
  return {}
}

export const AccountConnectionModal: React.FC<AccountConnectionModalProps> = ({
  isOpen,
  onClose,
  defaultType = 'NAVER_IMAP',
  editingAccount = null,
}) => {
  const isEditing = Boolean(editingAccount)
  const [type, setType] = useState<AccountType>(
    editingAccount?.type || defaultType
  )
  const [name, setName] = useState(editingAccount?.name || '')
  const [config, setConfig] = useState<AccountPayloadConfig>(() =>
    getInitialConfig(editingAccount?.type || defaultType, editingAccount)
  )
  const [clearApiKey, setClearApiKey] = useState(false)
  const [error, setError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const queryClient = useQueryClient()
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    if (isOpen) {
      const nextType = editingAccount?.type || defaultType
      setType(nextType)
      setName(editingAccount?.name || '')
      setConfig(getInitialConfig(nextType, editingAccount))
      setClearApiKey(false)
      setError('')
    }
  }, [isOpen, defaultType, editingAccount])

  useEffect(() => {
    const dialog = dialogRef.current
    if (isOpen) {
      if (dialog && !dialog.open) {
        dialog.showModal()
      }
    } else {
      if (dialog && dialog.open) {
        dialog.close()
      }
    }
  }, [isOpen])

  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onClose()
    }
  }

  const handleTypeChange = (nextType: AccountType) => {
    setType(nextType)
    setConfig(getInitialConfig(nextType))
    setClearApiKey(false)
    setError('')
  }

  const handleProviderChange = (providerId: string) => {
    const preset = AI_PROVIDER_PRESETS.find((p) => p.id === providerId)
    setConfig((prev) => {
      const current = prev as AiApiAccountConfig
      return {
        ...current,
        provider: providerId,
        baseUrl:
          preset && preset.id !== 'custom' ? preset.baseUrl : current.baseUrl,
        defaultModel:
          preset && preset.id !== 'custom'
            ? preset.defaultModel
            : current.defaultModel,
      }
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setIsSubmitting(true)
    try {
      let payloadConfig: AccountPayloadConfig
      if (type === 'NAVER_IMAP') {
        const imap = config as NaverImapAccountConfig
        payloadConfig = {
          username: imap.username?.trim() || '',
          host: imap.host?.trim() || 'imap.naver.com',
          port: Number(imap.port) || 993,
          ...(imap.password ? { password: imap.password } : {}),
        }
      } else if (type === 'AI_API') {
        const ai = config as AiApiAccountConfig
        const trimmedUrl = ai.baseUrl?.trim() || ''
        if (!trimmedUrl) {
          throw new Error('API Base URL is required.')
        }
        payloadConfig = {
          provider: ai.provider || 'custom',
          baseUrl: trimmedUrl,
          defaultModel: ai.defaultModel?.trim() || '',
          ...(clearApiKey
            ? { apiKey: '' }
            : ai.apiKey
              ? { apiKey: ai.apiKey }
              : {}),
        }
      } else if (type === 'NOTION') {
        const notion = config as NotionAccountConfig
        payloadConfig = {
          ...(notion.token ? { token: notion.token } : {}),
        }
      } else {
        throw new Error('Unknown account type')
      }

      if (isEditing && editingAccount) {
        await api.put(`/accounts/${editingAccount.id}`, {
          type,
          name: name.trim(),
          config: payloadConfig,
        })
      } else {
        await api.post('/accounts', {
          type,
          name: name.trim(),
          config: payloadConfig,
        })
      }
      await queryClient.invalidateQueries({ queryKey: ['accounts'] })
      onClose()
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to save account'
      console.error('Failed to save account:', err)
      setError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleConfigChange = (key: string, value: string | number) => {
    setConfig((prev: AccountPayloadConfig) => ({ ...prev, [key]: value }))
  }

  const aiConfig = config as AiApiAccountConfig
  const imapConfig = config as NaverImapAccountConfig
  const notionConfig = config as NotionAccountConfig
  const selectedPreset = AI_PROVIDER_PRESETS.find(
    (p) => p.id === aiConfig.provider
  )

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={handleBackdropClick}
      className="fixed inset-0 m-auto border-0 bg-transparent p-0 outline-none backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="bg-[#0D0E12]/90 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl w-[500px] max-w-[92vw] max-h-[90vh] flex flex-col text-white">
        <div className="p-6 border-b border-white/10 flex justify-between items-center">
          <h3 className="text-xl font-bold">
            {isEditing ? 'Edit Account' : 'Connect New Account'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-white/50 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          autoComplete="off"
          className="p-8 flex-1 overflow-y-auto"
        >
          {error && (
            <div className="mb-4 p-3 rounded-xl bg-[#FF2E63]/10 border border-[#FF2E63]/30 text-[#FF2E63] text-xs">
              {error}
            </div>
          )}

          <div className="mb-6">
            <label className="block text-sm font-medium text-white/80 mb-2">
              Account Type
            </label>
            <select
              className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-[#8A3FFC] focus:border-transparent transition-all duration-200 disabled:opacity-60"
              value={type}
              disabled={isEditing}
              onChange={(e) => handleTypeChange(e.target.value as AccountType)}
            >
              <option value="NAVER_IMAP" className="bg-[#0D0E12]">
                Email (IMAP)
              </option>
              <option value="AI_API" className="bg-[#0D0E12]">
                AI API Key (OpenAI / Gemini / Custom)
              </option>
              <option value="NOTION" className="bg-[#0D0E12]">
                Notion
              </option>
            </select>
          </div>

          <Input
            label="Account Name (Alias)"
            name="account_alias"
            autoComplete="off"
            placeholder={
              type === 'AI_API'
                ? 'e.g. My OpenAI Key / Gemini Flash'
                : type === 'NAVER_IMAP'
                  ? 'e.g. My Personal Email'
                  : 'e.g. Team Notion Workspace'
            }
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />

          {type === 'NAVER_IMAP' && (
            <>
              <Input
                label="Email Address"
                name="imap_username"
                type="email"
                autoComplete="off"
                placeholder="user@naver.com"
                value={imapConfig.username || ''}
                onChange={(e) => handleConfigChange('username', e.target.value)}
                required
              />
              <Input
                label={
                  isEditing && editingAccount?.credentials.hasPassword
                    ? 'Password (비워두면 기존 비밀번호 유지)'
                    : 'Password'
                }
                name="imap_password"
                type="password"
                autoComplete="new-password"
                placeholder={
                  isEditing && editingAccount?.credentials.hasPassword
                    ? '변경할 때만 입력'
                    : 'IMAP / App Password'
                }
                value={imapConfig.password || ''}
                onChange={(e) => handleConfigChange('password', e.target.value)}
                required={
                  !isEditing || !editingAccount?.credentials.hasPassword
                }
              />
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="IMAP Host"
                  name="imap_host"
                  autoComplete="off"
                  value={imapConfig.host || 'imap.naver.com'}
                  onChange={(e) => handleConfigChange('host', e.target.value)}
                />
                <Input
                  label="IMAP Port"
                  name="imap_port"
                  type="number"
                  autoComplete="off"
                  value={imapConfig.port || 993}
                  onChange={(e) =>
                    handleConfigChange(
                      'port',
                      parseInt(e.target.value, 10) || 993
                    )
                  }
                />
              </div>
            </>
          )}

          {type === 'AI_API' && (
            <>
              <div className="mb-4">
                <label className="block text-sm font-medium text-white/80 mb-2">
                  Provider Preset
                </label>
                <select
                  className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white focus:outline-none focus:ring-2 focus:ring-[#8A3FFC] focus:border-transparent transition-all duration-200"
                  value={aiConfig.provider || 'custom'}
                  onChange={(e) => handleProviderChange(e.target.value)}
                >
                  {AI_PROVIDER_PRESETS.map((preset) => (
                    <option
                      key={preset.id}
                      value={preset.id}
                      className="bg-[#0D0E12]"
                    >
                      {preset.label}
                    </option>
                  ))}
                </select>
              </div>

              <Input
                label="API Base URL"
                name="ai_base_url"
                autoComplete="off"
                placeholder="https://api.example.com/v1"
                value={aiConfig.baseUrl || ''}
                onChange={(e) => handleConfigChange('baseUrl', e.target.value)}
                required
              />

              <Input
                label={
                  isEditing && editingAccount?.credentials.hasApiKey
                    ? 'API Key (비워두면 기존 키 유지)'
                    : selectedPreset?.requiresKey
                      ? 'API Key'
                      : 'API Key (Optional)'
                }
                name="ai_api_key"
                type="password"
                autoComplete="new-password"
                placeholder={
                  isEditing && editingAccount?.credentials.hasApiKey
                    ? '변경할 때만 입력'
                    : 'Enter API key'
                }
                disabled={clearApiKey}
                value={aiConfig.apiKey || ''}
                onChange={(e) => handleConfigChange('apiKey', e.target.value)}
                required={
                  !isEditing &&
                  Boolean(selectedPreset?.requiresKey) &&
                  !clearApiKey
                }
              />

              {isEditing && editingAccount?.credentials.hasApiKey && (
                <label className="flex items-center gap-2 text-xs text-white/60 -mt-2 mb-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={clearApiKey}
                    onChange={(e) => {
                      setClearApiKey(e.target.checked)
                      if (e.target.checked) {
                        handleConfigChange('apiKey', '')
                      }
                    }}
                  />
                  저장된 API 키 삭제
                </label>
              )}

              <Input
                label="Default Model (Optional)"
                name="ai_default_model"
                autoComplete="off"
                placeholder="e.g. gpt-4o-mini, gemini-2.5-flash"
                value={aiConfig.defaultModel || ''}
                onChange={(e) =>
                  handleConfigChange('defaultModel', e.target.value)
                }
              />
              <p className="text-[11px] text-white/40 -mt-2 mb-2 leading-relaxed">
                API 키는 서버 DB에 암호화(AES-256-GCM)되어 저장되며 워크플로우
                노드에서 계정을 선택해 재사용할 수 있습니다.
              </p>
            </>
          )}

          {type === 'NOTION' && (
            <>
              <Input
                label={
                  isEditing && editingAccount?.credentials.hasToken
                    ? 'Integration Token (비워두면 기존 토큰 유지)'
                    : 'Integration Token'
                }
                name="notion_token"
                type="password"
                autoComplete="new-password"
                placeholder={
                  isEditing && editingAccount?.credentials.hasToken
                    ? '변경할 때만 입력'
                    : 'secret_...'
                }
                value={notionConfig.token || ''}
                onChange={(e) => handleConfigChange('token', e.target.value)}
                required={!isEditing || !editingAccount?.credentials.hasToken}
              />
              <p className="text-xs text-white/50 mt-1">
                Create an integration at{' '}
                <a
                  href="https://www.notion.so/my-integrations"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#8A3FFC] hover:text-[#E02DFF] hover:underline transition-colors"
                >
                  Notion Developers
                </a>
                .
              </p>
            </>
          )}

          <div className="mt-8 flex justify-end space-x-3">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : 'Connect Account'}
            </Button>
          </div>
        </form>
      </div>
    </dialog>
  )
}
