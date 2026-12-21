import React, { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Card } from '@atomaton/ui'
import { api } from '../utils/api'
import { AccountConnectionModal } from '../components/AccountConnectionModal'
import {
  AI_PROVIDER_PRESETS,
  type AccountResponse,
  type AccountType,
} from '../types/workflow'

type FilterTab = 'ALL' | AccountType

const TYPE_META: Record<
  AccountType,
  { label: string; badgeClass: string; tabLabel: string }
> = {
  NAVER_IMAP: {
    label: 'Email (IMAP)',
    badgeClass: 'bg-[#8A3FFC]/20 text-[#8A3FFC] border-[#8A3FFC]/30',
    tabLabel: 'Email (IMAP)',
  },
  AI_API: {
    label: 'AI API Key',
    badgeClass: 'bg-[#00F5A0]/15 text-[#00F5A0] border-[#00F5A0]/30',
    tabLabel: 'AI API Keys',
  },
  NOTION: {
    label: 'Notion',
    badgeClass: 'bg-[#E02DFF]/15 text-[#E02DFF] border-[#E02DFF]/30',
    tabLabel: 'Notion',
  },
}

const getProviderLabel = (providerId?: string): string => {
  if (!providerId) return 'Custom'
  return (
    AI_PROVIDER_PRESETS.find((p) => p.id === providerId)?.label || providerId
  )
}

export const Accounts: React.FC = () => {
  const [activeTab, setActiveTab] = useState<FilterTab>('ALL')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingAccount, setEditingAccount] = useState<AccountResponse | null>(
    null
  )
  const queryClient = useQueryClient()

  const {
    data: accounts = [],
    isLoading,
    error,
  } = useQuery<AccountResponse[]>({
    queryKey: ['accounts'],
    queryFn: () => api.get<AccountResponse[]>('/accounts'),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.delete(`/accounts/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['accounts'] })
    },
    onError: (err: unknown) => {
      const message =
        err instanceof Error ? err.message : 'Failed to delete account'
      alert(message)
    },
  })

  const handleOpenCreate = () => {
    setEditingAccount(null)
    setIsModalOpen(true)
  }

  const handleOpenEdit = (account: AccountResponse) => {
    setEditingAccount(account)
    setIsModalOpen(true)
  }

  const handleDelete = (account: AccountResponse) => {
    const label = account.name || TYPE_META[account.type]?.label || account.type
    if (
      window.confirm(
        `Delete account "${label}"? Workflows referencing this account may fail until reassigned.`
      )
    ) {
      deleteMutation.mutate(account.id)
    }
  }

  const filteredAccounts =
    activeTab === 'ALL'
      ? accounts
      : accounts.filter((acc) => acc.type === activeTab)

  const defaultModalType: AccountType =
    activeTab === 'ALL' ? 'NAVER_IMAP' : activeTab

  const tabs: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'ALL', label: 'All', count: accounts.length },
    {
      id: 'NAVER_IMAP',
      label: TYPE_META.NAVER_IMAP.tabLabel,
      count: accounts.filter((a) => a.type === 'NAVER_IMAP').length,
    },
    {
      id: 'AI_API',
      label: TYPE_META.AI_API.tabLabel,
      count: accounts.filter((a) => a.type === 'AI_API').length,
    },
    {
      id: 'NOTION',
      label: TYPE_META.NOTION.tabLabel,
      count: accounts.filter((a) => a.type === 'NOTION').length,
    },
  ]

  return (
    <div className="space-y-8 py-4 relative z-10">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-white to-white/60">
            Connected Accounts
          </h1>
          <p className="mt-2 text-sm text-white/50">
            이메일(IMAP), AI API 키, Notion 연동 정보를 계정별로 안전하게
            암호화하여 관리합니다.
          </p>
        </div>
        <Button onClick={handleOpenCreate}>+ Connect Account</Button>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all border ${
              activeTab === tab.id
                ? 'bg-[#8A3FFC]/20 text-white border-[#8A3FFC]/50'
                : 'bg-white/5 text-white/60 border-white/10 hover:text-white hover:bg-white/10'
            }`}
          >
            {tab.label}
            <span className="ml-2 px-1.5 py-0.5 rounded-full bg-white/10 text-[10px]">
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <Card
              key={i}
              className="p-6 border border-white/5 bg-white/[0.02] animate-pulse space-y-3"
            >
              <div className="h-5 w-24 bg-white/10 rounded-full" />
              <div className="h-6 w-44 bg-white/10 rounded" />
              <div className="h-4 w-56 bg-white/10 rounded" />
            </Card>
          ))}
        </div>
      ) : error ? (
        <Card className="p-6 border border-[#FF2E63]/30 bg-[#FF2E63]/10 text-[#FF2E63] text-sm">
          Failed to load connected accounts.
        </Card>
      ) : filteredAccounts.length === 0 ? (
        <Card className="p-10 border border-white/10 bg-white/[0.02] text-center space-y-4">
          <div className="text-lg font-semibold text-white">
            연결된 계정이 없습니다
          </div>
          <p className="text-sm text-white/50">
            이메일(IMAP), AI API 키, 또는 Notion 토큰을 등록해 워크플로우에서
            재사용해 보세요.
          </p>
          <Button onClick={handleOpenCreate}>+ Connect First Account</Button>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredAccounts.map((account) => {
            const meta = TYPE_META[account.type] || {
              label: account.type,
              badgeClass: 'bg-white/10 text-white border-white/20',
            }
            const creds = account.credentials || {}

            return (
              <Card
                key={account.id}
                className="p-6 border border-white/10 bg-white/[0.03] backdrop-blur-md flex flex-col justify-between gap-4 hover:border-white/20 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
                    >
                      {meta.label}
                    </span>
                    <span className="text-[11px] text-white/40">
                      {new Date(account.created_at).toLocaleDateString()}
                    </span>
                  </div>

                  <div>
                    <h2 className="text-lg font-bold text-white truncate">
                      {account.name || meta.label}
                    </h2>
                  </div>

                  {account.type === 'NAVER_IMAP' && (
                    <div className="space-y-1 text-xs text-white/60">
                      <div className="truncate">
                        Email:{' '}
                        <span className="text-white/90 font-mono">
                          {creds.username || '-'}
                        </span>
                      </div>
                      <div className="truncate">
                        Server:{' '}
                        <span className="text-white/80 font-mono">
                          {creds.host || 'imap.naver.com'}:{creds.port || 993}
                        </span>
                      </div>
                      <div>
                        비밀번호:{' '}
                        <span
                          className={
                            creds.hasPassword
                              ? 'text-[#00F5A0]'
                              : 'text-amber-300'
                          }
                        >
                          {creds.hasPassword ? '암호화 저장됨' : '미설정'}
                        </span>
                      </div>
                    </div>
                  )}

                  {account.type === 'AI_API' && (
                    <div className="space-y-1 text-xs text-white/60">
                      <div>
                        Provider:{' '}
                        <span className="text-white/90">
                          {getProviderLabel(creds.provider)}
                        </span>
                      </div>
                      <div className="truncate">
                        URL:{' '}
                        <span className="text-white/80 font-mono">
                          {creds.baseUrl || '-'}
                        </span>
                      </div>
                      <div>
                        Model:{' '}
                        <span className="text-white/80 font-mono">
                          {creds.defaultModel || '미지정'}
                        </span>
                      </div>
                      <div>
                        API Key:{' '}
                        <span
                          className={
                            creds.hasApiKey
                              ? 'text-[#00F5A0]'
                              : 'text-amber-300'
                          }
                        >
                          {creds.hasApiKey ? '암호화 저장됨' : '미설정'}
                        </span>
                      </div>
                    </div>
                  )}

                  {account.type === 'NOTION' && (
                    <div className="space-y-1 text-xs text-white/60">
                      <div>
                        Integration Token:{' '}
                        <span
                          className={
                            creds.hasToken ? 'text-[#00F5A0]' : 'text-amber-300'
                          }
                        >
                          {creds.hasToken ? '암호화 저장됨' : '미설정'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => handleOpenEdit(account)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/15 text-white/80 hover:text-white border border-white/10 transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(account)}
                    disabled={deleteMutation.isPending}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#FF2E63]/10 hover:bg-[#FF2E63]/20 text-[#FF2E63] border border-[#FF2E63]/25 transition-colors disabled:opacity-50"
                  >
                    Delete
                  </button>
                </div>
              </Card>
            )
          })}
        </div>
      )}

      <AccountConnectionModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setEditingAccount(null)
        }}
        defaultType={defaultModalType}
        editingAccount={editingAccount}
      />
    </div>
  )
}
