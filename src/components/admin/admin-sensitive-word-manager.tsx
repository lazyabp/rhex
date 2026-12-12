"use client"

import { useRouter } from "next/navigation"
import { Ban, Info, Pencil, Play, Shield, ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react"
import { useMemo, useState } from "react"

import { AdminPaginationBar } from "@/components/admin/admin-pagination-bar"
import { AdminSummaryStrip } from "@/components/admin/admin-summary-strip"
import { showConfirm } from "@/components/ui/alert-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { formatDateTime, formatNumber } from "@/lib/formatters"

interface SensitiveWordItem {
  id: string
  word: string
  matchType: string
  actionType: string
  status: boolean
  createdAt: string
}

interface SensitiveHitResult {
  ruleId: string
  word: string
  matchType: string
  actionType: string
  matchedTexts: string[]
  matchCount: number
}

interface SensitiveTestResult {
  text: string
  hits: SensitiveHitResult[]
  shouldReject: boolean
  wasReplaced: boolean
  sanitizedText: string
  ruleCount: number
  invalidRules: string[]
}

interface AdminSensitiveWordManagerProps {
  data: {
    words: SensitiveWordItem[]
    summary: {
      total: number
      active: number
      reject: number
      replace: number
    }
    pagination: {
      page: number
      pageSize: number
      total: number
      totalPages: number
      hasPrevPage: boolean
      hasNextPage: boolean
    }
  }
}

const text = {
  totalRules: "规则总数",
  activeRules: "启用规则",
  rejectRules: "直接拦截",
  replaceRules: "自动替换",
  addTitle: "新增敏感词规则",
  addDescription: "支持一行一个批量新增，当前只保留拦截和替换两种处理方式。",
  placeholder: "输入敏感词、短语或正则表达式，支持批量粘贴，一行一个",
  emptyWord: "敏感词不能为空",
  saveSuccess: "保存成功",
  saveFailed: "保存失败",
  saving: "保存中...",
  addOne: "新增规则",
  addMany: "批量新增",
  libraryTitle: "敏感词库",
  libraryDescription: "统一管理拦截与替换规则，旧的审核型规则会按拦截处理。",
  noRules: "当前还没有敏感词规则。",
  update: "更新",
  perPage: "页",
  selectedPrefix: "已选中",
  selectedSuffix: "条规则",
  batchHint: "可勾选多条规则进行批量管理",
  batchEnable: "批量启用",
  batchDisable: "批量停用",
  batchDelete: "批量删除",
  clearAll: "一键清空",
  clearSelection: "取消选择",
  selectCurrentPage: "选择当前页规则",
  word: "敏感词",
  matchType: "匹配方式",
  actionType: "处理方式",
  status: "状态",
  actions: "操作",
  enabled: "启用中",
  disabled: "已停用",
  enable: "启用",
  disable: "停用",
  delete: "删除",
  deleteTitle: "删除敏感词规则",
  deleteConfirm: "确认删除规则",
  deleteConfirmSuffix: "吗？删除后将立即失效。",
  batchDeleteTitle: "批量删除敏感词规则",
  batchDeleteConfirm: "确认删除已选中的",
  clearAllTitle: "清空敏感词库",
  clearAllConfirm: "确认清空全部敏感词规则吗？删除后所有敏感词拦截和替换规则将立即失效。",
  pagePrefix: "第",
  pageMiddle: "/",
  pageSuffix: "页",
  pageSizePrefix: "每页",
  pageSizeSuffix: "条",
  totalPrefix: "共",
  totalSuffix: "条规则",
  previousPage: "上一页",
  nextPage: "下一页",
  contains: "包含匹配",
  exact: "完全匹配",
  regex: "正则匹配",
  reject: "直接拦截",
  replace: "自动替换",
  edit: "编辑",
  editTitle: "编辑敏感词规则",
  editDescription: "修改后规则立即生效，敏感词不能与其他规则重复。",
  cancel: "取消",
  save: "保存",
  enabledStatus: "启用",
  disabledStatus: "停用",
  testTitle: "命中测试",
  testDescription: "用当前已启用的规则试跑一段文本，查看命中的规则与最终处理结果。",
  testPlaceholder: "粘贴需要检测的文本，例如：加微信 vx:abc123 领取广告资源",
  testButton: "开始测试",
  testing: "测试中...",
  clear: "清空",
  testFailed: "测试失败，请稍后重试",
  hitCountPrefix: "命中",
  hitCountSuffix: "条规则",
  ruleCountPrefix: "参与规则",
  rejectResult: "处理结果：拦截提交",
  replaceResult: "处理结果：替换后通过",
  passResult: "处理结果：通过",
  noHit: "未命中任何规则。",
  matchedPrefix: "匹配片段：",
  replacedText: "替换后内容",
  invalidRegexPrefix: "以下正则规则无效，已被忽略：",
  helpTitle: "规则怎么写？",
}

const matchTypeOptions = [
  { value: "CONTAINS", label: text.contains },
  { value: "EXACT", label: text.exact },
  { value: "REGEX", label: text.regex },
]

const actionTypeOptions = [
  { value: "REJECT", label: text.reject },
  { value: "REPLACE", label: text.replace },
]

export function AdminSensitiveWordManager({ data }: AdminSensitiveWordManagerProps) {
  const router = useRouter()
  const [wordInput, setWordInput] = useState("")
  const [matchType, setMatchType] = useState("CONTAINS")
  const [actionType, setActionType] = useState("REJECT")
  const [pageSize, setPageSize] = useState(String(data.pagination.pageSize))
  const [message, setMessage] = useState("")
  const [saving, setSaving] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [editingRule, setEditingRule] = useState<SensitiveWordItem | null>(null)
  const [editWord, setEditWord] = useState("")
  const [editMatchType, setEditMatchType] = useState("CONTAINS")
  const [editActionType, setEditActionType] = useState("REJECT")
  const [editStatus, setEditStatus] = useState("true")
  const [editMessage, setEditMessage] = useState("")
  const [editSaving, setEditSaving] = useState(false)
  const [testText, setTestText] = useState("")
  const [testResult, setTestResult] = useState<SensitiveTestResult | null>(null)
  const [testError, setTestError] = useState("")
  const [testing, setTesting] = useState(false)

  const summary = useMemo(() => data.summary, [data.summary])
  const batchCount = useMemo(() => {
    return new Set(wordInput.split(/\r?\n/).map((item) => item.trim()).filter(Boolean)).size
  }, [wordInput])
  const currentPageIds = useMemo(() => data.words.map((item) => item.id), [data.words])
  const selectedCount = selectedIds.length
  const allCurrentPageSelected = currentPageIds.length > 0 && currentPageIds.every((id) => selectedIds.includes(id))
  const someCurrentPageSelected = currentPageIds.some((id) => selectedIds.includes(id))

  function toggleSelectAllCurrentPage(checked: boolean) {
    setSelectedIds((current) => {
      if (!checked) {
        return current.filter((id) => !currentPageIds.includes(id))
      }

      return [...new Set([...current, ...currentPageIds])]
    })
  }

  function toggleSelectOne(id: string, checked: boolean) {
    setSelectedIds((current) => checked
      ? [...new Set([...current, id])]
      : current.filter((item) => item !== id),
    )
  }

  async function createRule() {
    if (!wordInput.trim()) {
      setMessage(text.emptyWord)
      return
    }

    setSaving(true)
    setMessage("")
    const response = await fetch("/api/admin/sensitive-words", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ word: wordInput, matchType, actionType }),
    })
    const result = await response.json()
    setMessage(result.message ?? (response.ok ? text.saveSuccess : text.saveFailed))
    setSaving(false)
    if (response.ok) {
      setWordInput("")
      router.refresh()
    }
  }

  function openEdit(rule: SensitiveWordItem) {
    setEditingRule(rule)
    setEditWord(rule.word)
    setEditMatchType(normalizeClientMatchType(rule.matchType))
    setEditActionType(normalizeClientActionType(rule.actionType))
    setEditStatus(String(rule.status))
    setEditMessage("")
  }

  async function saveEdit() {
    if (!editingRule) {
      return
    }

    if (!editWord.trim()) {
      setEditMessage(text.emptyWord)
      return
    }

    setEditSaving(true)
    setEditMessage("")
    try {
      const response = await fetch("/api/admin/sensitive-words", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingRule.id,
          word: editWord,
          matchType: editMatchType,
          actionType: editActionType,
          status: editStatus === "true",
        }),
      })
      const result = await response.json()
      if (!response.ok) {
        setEditMessage(result.message ?? text.saveFailed)
        return
      }

      setEditingRule(null)
      setMessage(text.saveSuccess)
      router.refresh()
    } catch {
      setEditMessage(text.saveFailed)
    } finally {
      setEditSaving(false)
    }
  }

  async function runTest() {
    if (!testText.trim()) {
      return
    }

    setTesting(true)
    setTestError("")
    try {
      const response = await fetch("/api/admin/sensitive-words/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: testText }),
      })
      const result = await response.json()
      if (!response.ok) {
        setTestError(result.message ?? text.testFailed)
        return
      }

      setTestResult(result.data as SensitiveTestResult)
    } catch {
      setTestError(text.testFailed)
    } finally {
      setTesting(false)
    }
  }

  async function toggleStatus(id: string, status: boolean) {
    const response = await fetch("/api/admin/sensitive-words", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: !status }),
    })
    if (response.ok) {
      router.refresh()
    }
  }

  async function batchToggleStatus(status: boolean) {
    if (selectedIds.length === 0) {
      return
    }

    setSaving(true)
    await Promise.all(selectedIds.map((id) => fetch("/api/admin/sensitive-words", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    })))
    setSaving(false)
    setSelectedIds([])
    router.refresh()
  }

  async function removeRule(id: string, wordLabel: string) {
    const confirmed = await showConfirm({
      title: text.deleteTitle,
      description: `${text.deleteConfirm}“${wordLabel}”${text.deleteConfirmSuffix}`,
      confirmText: text.delete,
      variant: "danger",
    })

    if (!confirmed) {
      return
    }

    const response = await fetch("/api/admin/sensitive-words", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    })
    if (response.ok) {
      router.refresh()
    }
  }

  async function batchRemoveRules() {
    if (selectedIds.length === 0) {
      return
    }

    const confirmed = await showConfirm({
      title: text.batchDeleteTitle,
      description: `${text.batchDeleteConfirm} ${selectedIds.length} ${text.selectedSuffix}${text.deleteConfirmSuffix}`,
      confirmText: text.delete,
      variant: "danger",
    })

    if (!confirmed) {
      return
    }

    setSaving(true)
    const response = await fetch("/api/admin/sensitive-words", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selectedIds }),
    })
    setSaving(false)
    if (response.ok) {
      setSelectedIds([])
      router.refresh()
    }
  }

  async function clearAllRules() {
    const confirmed = await showConfirm({
      title: text.clearAllTitle,
      description: text.clearAllConfirm,
      confirmText: text.clearAll,
      variant: "danger",
    })

    if (!confirmed) {
      return
    }

    setSaving(true)
    const response = await fetch("/api/admin/sensitive-words", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearAll: true }),
    })
    setSaving(false)
    if (response.ok) {
      setSelectedIds([])
      router.refresh()
    }
  }

  function buildPageHref(page: number) {
    const search = new URLSearchParams({
      tab: "security",
      securityPage: String(page),
      securityPageSize: String(data.pagination.pageSize),
    })
    return `/admin?${search.toString()}`
  }

  return (
    <div className="space-y-4">
      <AdminSummaryStrip
        items={[
          { label: text.totalRules, value: summary.total, icon: <Shield className="h-4 w-4" /> },
          { label: text.activeRules, value: summary.active, icon: <ShieldCheck className="h-4 w-4" />, tone: "emerald" },
          { label: text.rejectRules, value: summary.reject, icon: <Ban className="h-4 w-4" />, tone: "rose" },
          { label: text.replaceRules, value: summary.replace, icon: <ShieldAlert className="h-4 w-4" />, tone: "amber" },
        ]}
      />

      <Card>
        <CardHeader>
          <CardTitle>{text.addTitle}</CardTitle>
          <CardDescription>{text.addDescription}</CardDescription>
        </CardHeader>
        <CardContent className="py-4">
          <div className="grid gap-3 xl:grid-cols-[minmax(320px,1.6fr)_160px_160px_auto]">
            <div className="space-y-2">
              <Textarea
                value={wordInput}
                onChange={(event) => setWordInput(event.target.value)}
                placeholder={text.placeholder}
                rows={6}
                className="min-h-[132px] rounded-xl bg-background px-4 py-3"
              />
              <p className="text-xs text-muted-foreground">
                {`当前待新增 ${formatNumber(batchCount)} 条规则，重复词会自动跳过。`}
              </p>
            </div>
            <Select value={matchType} onValueChange={setMatchType}>
              <SelectTrigger className="h-10 rounded-full bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {matchTypeOptions.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={actionType} onValueChange={setActionType}>
              <SelectTrigger className="h-10 rounded-full bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {actionTypeOptions.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button type="button" className="h-10 rounded-full px-4 text-xs" disabled={saving} onClick={createRule}>
              {saving ? text.saving : batchCount > 1 ? text.addMany : text.addOne}
            </Button>
          </div>
          <div className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              <Info data-icon="inline-start" className="h-3.5 w-3.5" />
              {text.helpTitle}
            </div>
            <ul className="mt-2 grid gap-2 md:grid-cols-2">
              <li>
                <span className="font-medium text-foreground">包含匹配：</span>
                输入普通文字，内容中出现即命中，例如 <code className="rounded bg-background px-1 font-mono text-[11px] text-foreground">广告</code> 可命中“广告推广”；正则符号按普通文字处理。
              </li>
              <li>
                <span className="font-medium text-foreground">完全匹配：</span>
                整个内容与输入文字完全一致才命中（忽略首尾空格与大小写），例如 <code className="rounded bg-background px-1 font-mono text-[11px] text-foreground">广告</code> 不会命中“广告推广”。
              </li>
              <li>
                <span className="font-medium text-foreground">正则匹配：</span>
                只写表达式本身，<span className="font-medium text-foreground">不要写 /…/</span>，引擎已固定忽略大小写、全局、Unicode 模式。例如 <code className="rounded bg-background px-1 font-mono text-[11px] text-foreground">代[理肿]</code>、<code className="rounded bg-background px-1 font-mono text-[11px] text-foreground">{"(微信|vx)\\s*[:：]?\\s*[\\w-]{5,}"}</code>。表达式写错会被忽略，请先用命中测试验证。
              </li>
              <li>
                <span className="font-medium text-foreground">处理方式：</span>
                直接拦截会拒绝整段内容并提示“内容包含敏感词”；自动替换会把命中部分替换为 ** 后提交。若同时命中拦截规则，仍会被拦截。
              </li>
              <li>
                <span className="font-medium text-foreground">批量新增：</span>
                一行一个，重复词自动跳过，新增后默认启用；停用的规则不参与任何检测。
              </li>
            </ul>
          </div>
        </CardContent>
        {message ? (
          <CardFooter>
            <span className="text-sm text-muted-foreground">{message}</span>
          </CardFooter>
        ) : null}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{text.testTitle}</CardTitle>
          <CardDescription>{text.testDescription}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 py-4">
          <Textarea
            value={testText}
            onChange={(event) => setTestText(event.target.value)}
            placeholder={text.testPlaceholder}
            rows={4}
            className="min-h-[96px] rounded-xl bg-background px-4 py-3"
            aria-label={text.testTitle}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" className="h-9 rounded-full px-4 text-xs" disabled={testing || !testText.trim()} onClick={runTest}>
              <Play data-icon="inline-start" />
              {testing ? text.testing : text.testButton}
            </Button>
            {testResult || testText ? (
              <Button
                type="button"
                variant="ghost"
                className="h-9 rounded-full px-3 text-xs"
                disabled={testing}
                onClick={() => {
                  setTestText("")
                  setTestResult(null)
                  setTestError("")
                }}
              >
                <X data-icon="inline-start" />
                {text.clear}
              </Button>
            ) : null}
            <span className="text-xs text-muted-foreground">{`${text.ruleCountPrefix} ${formatNumber(data.summary.active)} 条`}</span>
          </div>
          {testError ? <p className="text-sm text-red-600 dark:text-red-400">{testError}</p> : null}
          {testResult ? (
            <div className="space-y-3 rounded-xl border border-border/70 bg-muted/30 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="outline">{`${text.hitCountPrefix} ${formatNumber(testResult.hits.length)} ${text.hitCountSuffix}`}</Badge>
                <Badge className={testResult.shouldReject
                  ? "border-transparent bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200"
                  : testResult.wasReplaced
                    ? "border-transparent bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200"
                    : "border-transparent bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200"}>
                  {testResult.shouldReject ? text.rejectResult : testResult.wasReplaced ? text.replaceResult : text.passResult}
                </Badge>
                <span className="text-muted-foreground">{`${text.ruleCountPrefix} ${formatNumber(testResult.ruleCount)} 条`}</span>
              </div>
              {testResult.invalidRules.length > 0 ? (
                <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
                  {`${text.invalidRegexPrefix}${testResult.invalidRules.join("、")}`}
                </p>
              ) : null}
              {testResult.hits.length > 0 ? (
                <ul className="space-y-2">
                  {testResult.hits.map((hit) => (
                    <li key={hit.ruleId} className="rounded-lg border border-border bg-background p-3 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{hit.word}</span>
                        <Badge variant="outline">{getMatchTypeLabel(hit.matchType)}</Badge>
                        <Badge variant="outline">{getActionTypeLabel(hit.actionType)}</Badge>
                        <span className="text-muted-foreground">{`命中 ${formatNumber(hit.matchCount)} 次`}</span>
                      </div>
                      <p className="mt-1.5 break-all font-mono text-[11px] text-muted-foreground">
                        {`${text.matchedPrefix}${hit.matchedTexts.join(" / ")}${hit.matchCount > hit.matchedTexts.length ? " …" : ""}`}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">{text.noHit}</p>
              )}
              {testResult.wasReplaced ? (
                <div>
                  <p className="mb-1 text-xs font-medium">{text.replacedText}</p>
                  <pre className="whitespace-pre-wrap break-words rounded-lg border border-border bg-background p-3 font-sans text-xs">{testResult.sanitizedText}</pre>
                </div>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="border-b">
          <CardTitle>{text.libraryTitle}</CardTitle>
          <CardDescription>{text.libraryDescription}</CardDescription>
          <CardAction>
            <form action="/admin" className="flex items-center gap-2">
              <input type="hidden" name="tab" value="security" />
              <input type="hidden" name="securityPage" value="1" />
              <input type="hidden" name="securityPageSize" value={pageSize} />
              <Select value={pageSize} onValueChange={setPageSize}>
                <SelectTrigger className="h-8 w-[104px] rounded-full bg-background text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[20, 50, 100].map((size) => <SelectItem key={size} value={String(size)}>{`${size} / ${text.perPage}`}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button type="submit" variant="outline" size="sm" className="rounded-full px-3 text-xs">{text.update}</Button>
            </form>
          </CardAction>
        </CardHeader>
        {data.words.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-3">
            <div className="text-xs text-muted-foreground">
              {selectedCount > 0
                ? `${text.selectedPrefix} ${selectedCount} ${text.selectedSuffix}`
                : text.batchHint}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" className="rounded-full px-3 text-xs" disabled={selectedCount === 0 || saving} onClick={() => batchToggleStatus(true)}>
                {text.batchEnable}
              </Button>
              <Button type="button" variant="outline" size="sm" className="rounded-full px-3 text-xs" disabled={selectedCount === 0 || saving} onClick={() => batchToggleStatus(false)}>
                {text.batchDisable}
              </Button>
              <Button type="button" size="sm" className="rounded-full bg-red-600 px-3 text-xs text-white hover:bg-red-500" disabled={selectedCount === 0 || saving} onClick={batchRemoveRules}>
                {text.batchDelete}
              </Button>
              <Button type="button" variant="destructive" size="sm" className="rounded-full px-3 text-xs" disabled={saving || data.pagination.total === 0} onClick={clearAllRules}>
                <Trash2 data-icon="inline-start" />
                {text.clearAll}
              </Button>
              {selectedCount > 0 ? (
                <Button type="button" variant="ghost" size="sm" className="rounded-full px-3 text-xs" disabled={saving} onClick={() => setSelectedIds([])}>
                  {text.clearSelection}
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        {data.words.length > 0 ? (
          <AdminPaginationBar
            pagination={data.pagination}
            buildPageHref={buildPageHref}
            itemLabel={text.totalSuffix}
            className="border-b border-border px-6 py-3"
            align="center"
            previousLabel={text.previousPage}
            nextLabel={text.nextPage}
          />
        ) : null}
        <CardContent className="px-0 py-0">
          {data.words.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-muted-foreground">{text.noRules}</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[52px]">
                    <Checkbox
                      checked={allCurrentPageSelected || someCurrentPageSelected}
                      onCheckedChange={(checked) => toggleSelectAllCurrentPage(checked === true)}
                      aria-label={text.selectCurrentPage}
                    />
                  </TableHead>
                  <TableHead>{text.word}</TableHead>
                  <TableHead className="w-[140px]">{text.matchType}</TableHead>
                  <TableHead className="w-[140px]">{text.actionType}</TableHead>
                  <TableHead className="w-[120px]">{text.status}</TableHead>
                  <TableHead className="w-[260px] text-right">{text.actions}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.words.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="align-top">
                      <Checkbox
                        checked={selectedIds.includes(item.id)}
                        onCheckedChange={(checked) => toggleSelectOne(item.id, checked === true)}
                        aria-label={`选择规则 ${item.word}`}
                      />
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{item.word}</div>
                        <div className="mt-1 text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</div>
                      </div>
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge variant="outline">{getMatchTypeLabel(item.matchType)}</Badge>
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge variant="outline">{getActionTypeLabel(item.actionType)}</Badge>
                    </TableCell>
                    <TableCell className="align-top">
                      <Badge className={item.status ? "border-transparent bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200" : "border-transparent bg-slate-100 text-slate-600 dark:bg-slate-500/15 dark:text-slate-300"}>
                        {item.status ? text.enabled : text.disabled}
                      </Badge>
                    </TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap justify-end gap-1.5">
                        <Button type="button" variant="outline" className="h-7 rounded-full px-2.5 text-xs" onClick={() => openEdit(item)}>
                          <Pencil data-icon="inline-start" />
                          {text.edit}
                        </Button>
                        <Button type="button" variant="outline" className="h-7 rounded-full px-2.5 text-xs" onClick={() => toggleStatus(item.id, item.status)}>
                          {item.status ? text.disable : text.enable}
                        </Button>
                        <Button type="button" className="h-7 rounded-full bg-red-600 px-2.5 text-xs text-white hover:bg-red-500" onClick={() => removeRule(item.id, item.word)}>
                          {text.delete}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
        <CardFooter>
          <AdminPaginationBar
            pagination={data.pagination}
            buildPageHref={buildPageHref}
            itemLabel={text.totalSuffix}
            className="w-full"
            align="center"
            previousLabel={text.previousPage}
            nextLabel={text.nextPage}
          />
        </CardFooter>
      </Card>

      <Dialog
        open={editingRule !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingRule(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{text.editTitle}</DialogTitle>
            <DialogDescription>{text.editDescription}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium" htmlFor="sensitive-edit-word">{text.word}</label>
              <Input
                id="sensitive-edit-word"
                value={editWord}
                onChange={(event) => setEditWord(event.target.value)}
                placeholder={text.placeholder}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="text-sm font-medium">{text.matchType}</span>
                <Select value={editMatchType} onValueChange={setEditMatchType}>
                  <SelectTrigger className="h-10 rounded-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {matchTypeOptions.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <span className="text-sm font-medium">{text.actionType}</span>
                <Select value={editActionType} onValueChange={setEditActionType}>
                  <SelectTrigger className="h-10 rounded-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {actionTypeOptions.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="text-sm font-medium">{text.status}</span>
              <Select value={editStatus} onValueChange={setEditStatus}>
                <SelectTrigger className="h-10 rounded-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">{text.enabledStatus}</SelectItem>
                  <SelectItem value="false">{text.disabledStatus}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {editMessage ? <p className="text-sm text-muted-foreground">{editMessage}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="rounded-full px-4 text-xs" onClick={() => setEditingRule(null)}>
              {text.cancel}
            </Button>
            <Button type="button" className="rounded-full px-4 text-xs" disabled={editSaving} onClick={saveEdit}>
              {editSaving ? text.saving : text.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function normalizeClientMatchType(value: string) {
  return matchTypeOptions.some((item) => item.value === value) ? value : "CONTAINS"
}

function normalizeClientActionType(value: string) {
  return actionTypeOptions.some((item) => item.value === value) ? value : "REJECT"
}

function getMatchTypeLabel(value: string) {
  return matchTypeOptions.find((item) => item.value === normalizeClientMatchType(value))?.label ?? value
}

function getActionTypeLabel(value: string) {
  return actionTypeOptions.find((item) => item.value === normalizeClientActionType(value))?.label ?? text.reject
}
