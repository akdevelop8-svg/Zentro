import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  apiAdminAdjustWallet,
  apiAdminCreatePlan,
  apiAdminCreateTransactionFlag,
  apiAdminDeactivatePlan,
  apiAdminExportReport,
  apiAdminGetOperationsSettings,
  apiAdminPlans,
  apiAdminReport,
  apiAdminRevokeSession,
  apiAdminSessions,
  apiAdminTransactionFlags,
  apiAdminUpdateOperationsSettings,
  apiAdminUpdatePlan,
  apiAdminUpdateTransactionFlag,
  type AdminOperationsSettings,
} from '../services/api';
import { AdminPlanItem, AdminSessionItem, AdminTransactionFlag } from '../types/zentro';
import { fileToBase64DataUrl } from '../utils/zentroLogic';

type Tab = 'plans' | 'limits' | 'reports' | 'flags' | 'wallet' | 'security';
type NumericOperationKey = 'dailyDepositLimitEtb' | 'dailyWithdrawalLimitEtb' | 'maxDepositPerTransactionEtb' | 'maxWithdrawalPerTransactionEtb' | 'highValueApprovalThresholdEtb';
type Props = { isSuperAdmin: boolean; permissions?: string[] };

const inputClass = 'w-full min-h-[40px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:ring-2 focus:ring-blue-600';
const buttonClass = 'min-h-[38px] rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-40';
const secondaryClass = 'min-h-[38px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 disabled:opacity-40';

const emptyOps: AdminOperationsSettings = {
  dailyDepositLimitEtb: 0,
  dailyWithdrawalLimitEtb: 0,
  maxDepositPerTransactionEtb: 0,
  maxWithdrawalPerTransactionEtb: 0,
  highValueApprovalThresholdEtb: 0,
  maintenanceStartAt: null,
  maintenanceEndAt: null,
  announcementStartAt: null,
  announcementEndAt: null,
  transactionReviewFlagsEnabled: true,
};

function toLocalDateTime(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
function toIso(value: string) {
  return value ? new Date(value).toISOString() : null;
}
function csvCell(value: unknown) {
  const text = value === null || value === undefined ? '' : String(value);
  return '"' + text.replace(/"/g, '""') + '"';
}
function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const csv = [keys.map(csvCell).join(','), ...rows.map((row) => keys.map((key) => csvCell(row[key])).join(','))].join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export const AdvancedAdminCenter: React.FC<Props> = ({ isSuperAdmin, permissions = [] }) => {
  const has = useCallback((key: string) => isSuperAdmin || permissions.includes(key), [isSuperAdmin, permissions.join(',')]);
  const tabs = useMemo(() => ([
    { id: 'plans' as const, label: 'Plans', permission: 'plans.view' },
    { id: 'limits' as const, label: 'Limits & Schedule', permission: 'operations.view' },
    { id: 'reports' as const, label: 'Reports & Export', permission: 'reports.view' },
    { id: 'flags' as const, label: 'Transaction Review', permission: 'transactions.view' },
    { id: 'wallet' as const, label: 'Wallet Control', permission: 'wallet.adjust' },
    { id: 'security' as const, label: 'Admin Security', permission: 'security.view' },
  ].filter((tab) => has(tab.permission))), [has]);
  const [tab, setTab] = useState<Tab>('plans');
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const [plans, setPlans] = useState<AdminPlanItem[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Partial<AdminPlanItem>>>({});
  const [newType, setNewType] = useState<'vip' | 'welfare'>('vip');
  const [newName, setNewName] = useState('');
  const [newPrice, setNewPrice] = useState('500');
  const [newDaily, setNewDaily] = useState('50');
  const [newDays, setNewDays] = useState('30');

  const [ops, setOps] = useState<AdminOperationsSettings>(emptyOps);
  const [announcementImage, setAnnouncementImage] = useState<string | null>(null);
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [report, setReport] = useState<Record<string, unknown> | null>(null);

  const [flags, setFlags] = useState<AdminTransactionFlag[]>([]);
  const [flagStatus, setFlagStatus] = useState<'All' | 'Open' | 'Under Review' | 'Resolved'>('All');
  const [flagType, setFlagType] = useState<'deposit' | 'withdrawal' | 'wallet'>('deposit');
  const [flagTransactionId, setFlagTransactionId] = useState('');
  const [flagSeverity, setFlagSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [flagNote, setFlagNote] = useState('');

  const [walletUserId, setWalletUserId] = useState('');
  const [walletAmount, setWalletAmount] = useState('');
  const [walletReason, setWalletReason] = useState('');
  const [sessions, setSessions] = useState<AdminSessionItem[]>([]);

  const show = (ok: boolean, text: string) => setNotice({ ok, text });
  const loadPlans = useCallback(async () => {
    if (!has('plans.view')) return;
    const result = await apiAdminPlans();
    setPlans(result.plans);
  }, [has]);
  const loadOps = useCallback(async () => {
    if (!has('operations.view')) return;
    const result = await apiAdminGetOperationsSettings();
    setOps({ ...emptyOps, ...result.controls });
  }, [has]);
  const loadReport = useCallback(async () => {
    if (!has('reports.view')) return;
    setReport(await apiAdminReport(period));
  }, [has, period]);
  const loadFlags = useCallback(async () => {
    if (!has('transactions.view')) return;
    const result = await apiAdminTransactionFlags(flagStatus);
    setFlags(result.flags);
  }, [has, flagStatus]);
  const loadSessions = useCallback(async () => {
    if (!has('security.view')) return;
    const result = await apiAdminSessions();
    setSessions(result.sessions);
  }, [has]);

  useEffect(() => {
    if (!tabs.some((item) => item.id === tab)) setTab(tabs[0]?.id ?? 'plans');
  }, [tabs, tab]);
  useEffect(() => { void loadPlans().catch((error) => show(false, error.message)); }, [loadPlans]);
  useEffect(() => { void loadOps().catch((error) => show(false, error.message)); }, [loadOps]);
  useEffect(() => { void loadReport().catch((error) => show(false, error.message)); }, [loadReport]);
  useEffect(() => { void loadFlags().catch((error) => show(false, error.message)); }, [loadFlags]);
  useEffect(() => { void loadSessions().catch((error) => show(false, error.message)); }, [loadSessions]);

  const savePlan = async (plan: AdminPlanItem) => {
    const draft = drafts[plan.id] || {};
    setBusy(true);
    try {
      const result = await apiAdminUpdatePlan(plan.id, draft);
      show(true, `Plan saved. ${result.changedExisting} existing customer plan record(s) updated.`);
      setDrafts((current) => { const next = { ...current }; delete next[plan.id]; return next; });
      await loadPlans();
    } catch (error) { show(false, (error as Error).message); }
    finally { setBusy(false); }
  };
  const createPlan = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await apiAdminCreatePlan({ type: newType, name: newName.trim(), investmentEtb: Number(newPrice), dailyIncomeEtb: Number(newDaily), durationDays: Number(newDays) });
      show(true, 'Plan created and made available to new purchasers.');
      setNewName(''); await loadPlans();
    } catch (error) { show(false, (error as Error).message); }
    finally { setBusy(false); }
  };
  const deactivatePlan = async (plan: AdminPlanItem) => {
    if (!window.confirm(`Deactivate ${plan.name}? Existing purchases and history will remain.`)) return;
    setBusy(true);
    try { await apiAdminDeactivatePlan(plan.id); show(true, 'Plan deactivated. Existing purchase history was kept.'); await loadPlans(); }
    catch (error) { show(false, (error as Error).message); }
    finally { setBusy(false); }
  };
  const saveOps = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await apiAdminUpdateOperationsSettings({
        dailyDepositLimitEtb: Number(ops.dailyDepositLimitEtb || 0),
        dailyWithdrawalLimitEtb: Number(ops.dailyWithdrawalLimitEtb || 0),
        maxDepositPerTransactionEtb: Number(ops.maxDepositPerTransactionEtb || 0),
        maxWithdrawalPerTransactionEtb: Number(ops.maxWithdrawalPerTransactionEtb || 0),
        highValueApprovalThresholdEtb: Number(ops.highValueApprovalThresholdEtb || 0),
        maintenanceStartAt: ops.maintenanceStartAt ? toIso(ops.maintenanceStartAt) : null,
        maintenanceEndAt: ops.maintenanceEndAt ? toIso(ops.maintenanceEndAt) : null,
        announcementStartAt: ops.announcementStartAt ? toIso(ops.announcementStartAt) : null,
        announcementEndAt: ops.announcementEndAt ? toIso(ops.announcementEndAt) : null,
        transactionReviewFlagsEnabled: Boolean(ops.transactionReviewFlagsEnabled),
        ...(announcementImage ? { announcementImageDataUrl: announcementImage } : {}),
      });
      setOps({ ...emptyOps, ...result.controls });
      setAnnouncementImage(null);
      show(true, 'Advanced transaction and schedule settings saved.');
    } catch (error) { show(false, (error as Error).message); }
    finally { setBusy(false); }
  };
  const uploadAnnouncement = async (file?: File) => {
    if (!file) return;
    try { setAnnouncementImage(await fileToBase64DataUrl(file)); show(true, 'Announcement image ready. Save the settings to publish it.'); }
    catch (error) { show(false, (error as Error).message); }
  };
  const exportReport = async (kind: 'deposits' | 'withdrawals' | 'customers' | 'commissions' | 'plan-sales' | 'welfare-sales') => {
    try {
      const result = await apiAdminExportReport(kind, period);
      downloadCsv(`zentro-${kind}-${period}.csv`, result.items);
      show(true, `${result.items.length} row(s) prepared for export.`);
    } catch (error) { show(false, (error as Error).message); }
  };
  const createFlag = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await apiAdminCreateTransactionFlag({ type: flagType, transactionId: flagTransactionId.trim(), severity: flagSeverity, note: flagNote.trim() });
      setFlagTransactionId(''); setFlagNote('');
      show(true, 'Transaction added to the review queue.'); await loadFlags();
    } catch (error) { show(false, (error as Error).message); }
    finally { setBusy(false); }
  };
  const changeFlag = async (id: string, status: 'Open' | 'Under Review' | 'Resolved') => {
    try { await apiAdminUpdateTransactionFlag(id, status); await loadFlags(); show(true, 'Transaction review status updated.'); }
    catch (error) { show(false, (error as Error).message); }
  };
  const adjustWallet = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!isSuperAdmin) return;
    setBusy(true);
    try {
      const result = await apiAdminAdjustWallet({
        requestId: crypto.randomUUID(), userId: walletUserId.trim(),
        amountEtb: Number(walletAmount), reason: walletReason.trim(),
      });
      show(true, `Wallet updated: ${result.balanceBeforeEtb.toLocaleString()} → ${result.balanceAfterEtb.toLocaleString()} ETB.`);
      setWalletAmount(''); setWalletReason('');
    } catch (error) { show(false, (error as Error).message); }
    finally { setBusy(false); }
  };
  const revokeSession = async (session: AdminSessionItem) => {
    if (session.isCurrent || !window.confirm(`Revoke the Admin session for ${session.username}?`)) return;
    try { await apiAdminRevokeSession(session.id); show(true, 'Admin session revoked.'); await loadSessions(); }
    catch (error) { show(false, (error as Error).message); }
  };

  const amountInput = (label: string, key: NumericOperationKey) => (
    <label className="block space-y-1">
      <span className="text-[11px] font-semibold text-slate-700">{label} (ETB, 0 = no limit)</span>
      <input className={inputClass} type="number" min="0" step="0.01" value={Number(ops[key] || 0)} onChange={(event) => setOps((prev) => ({ ...prev, [key]: Number(event.target.value) }))} />
    </label>
  );

  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-950">Advanced Admin Operations</h1>
        <p className="text-xs sm:text-sm text-slate-600">Plan catalogue, financial limits, reports, transaction review, wallet controls and Admin security.</p>
      </div>
      {notice && <div role="status" className={`rounded-xl border px-3 py-2 text-xs font-semibold ${notice.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>{notice.text}</div>}
      <div className="flex flex-wrap gap-2">
        {tabs.map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} className={tab === item.id ? buttonClass : secondaryClass}>{item.label}</button>)}
      </div>

      {tab === 'plans' && has('plans.view') && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-950">
            <strong>Important:</strong> Saving a plan price, daily profit, or duration updates both new purchases and existing customer plan records. Amounts already credited to customer wallets are not reversed or re-credited. Deactivation hides the plan from new purchases but keeps its history.
          </div>
          {has('plans.manage') && <form onSubmit={createPlan} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h2 className="font-bold text-sm">Add a plan</h2>
            <div className="grid grid-cols-2 gap-2">
              <select className={inputClass} value={newType} onChange={(e) => setNewType(e.target.value as 'vip'|'welfare')}><option value="vip">Daily VIP</option><option value="welfare">Welfare</option></select>
              <input className={inputClass} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Plan name" required maxLength={80}/>
              <input className={inputClass} type="number" min="0.01" step="0.01" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} placeholder="Price (ETB)" required/>
              <input className={inputClass} type="number" min="0.01" step="0.01" value={newDaily} onChange={(e) => setNewDaily(e.target.value)} placeholder="Daily profit (ETB)" required/>
              <input className={inputClass} type="number" min="1" max="365" step="1" value={newDays} onChange={(e) => setNewDays(e.target.value)} placeholder="Duration (days)" required/>
              <button className={buttonClass} disabled={busy}>Create plan</button>
            </div>
          </form>}
          <div className="space-y-3">
            {plans.map((plan) => {
              const draft = drafts[plan.id] || {};
              return <div key={plan.id} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div><p className="font-bold text-sm">{plan.name}</p><p className="text-[11px] text-slate-500">{plan.type.toUpperCase()} · {plan.id} · {plan.isActive ? 'Active' : 'Inactive'}</p></div>
                  <span className="text-xs font-semibold text-slate-600">{plan.isActive ? 'Available' : 'Hidden'}</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <label className="text-[11px] text-slate-600">Price<input className={inputClass} type="number" min="0.01" step="0.01" disabled={!has('plans.manage')} value={draft.investmentEtb ?? plan.investmentEtb} onChange={(e) => setDrafts((p) => ({ ...p, [plan.id]: { ...p[plan.id], investmentEtb: Number(e.target.value) } }))}/></label>
                  <label className="text-[11px] text-slate-600">Daily profit<input className={inputClass} type="number" min="0.01" step="0.01" disabled={!has('plans.manage')} value={draft.dailyIncomeEtb ?? plan.dailyIncomeEtb} onChange={(e) => setDrafts((p) => ({ ...p, [plan.id]: { ...p[plan.id], dailyIncomeEtb: Number(e.target.value) } }))}/></label>
                  <label className="text-[11px] text-slate-600">Duration<input className={inputClass} type="number" min="1" max="365" step="1" disabled={!has('plans.manage')} value={draft.durationDays ?? plan.durationDays} onChange={(e) => setDrafts((p) => ({ ...p, [plan.id]: { ...p[plan.id], durationDays: Number(e.target.value) } }))}/></label>
                </div>
                {has('plans.manage') && <div className="flex flex-wrap gap-2">
                  <button type="button" className={buttonClass} disabled={busy} onClick={() => void savePlan(plan)}>Save for everyone</button>
                  <button type="button" className={secondaryClass} disabled={busy} onClick={() => void apiAdminUpdatePlan(plan.id, { isActive: !plan.isActive }).then(loadPlans).then(() => show(true, 'Plan availability updated.')).catch((e) => show(false, e.message))}>{plan.isActive ? 'Hide plan' : 'Enable plan'}</button>
                  <button type="button" className={secondaryClass} disabled={busy || !plan.isActive} onClick={() => void deactivatePlan(plan)}>Deactivate</button>
                </div>}
              </div>;
            })}
          </div>
        </div>
      )}

      {tab === 'limits' && has('operations.view') && (
        <form onSubmit={saveOps} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
          <div><h2 className="font-bold text-sm">Transaction limits</h2><p className="text-[11px] text-slate-500">Enforced by the backend for every customer request. A value of zero disables that cap.</p></div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {amountInput('Daily deposit cap', 'dailyDepositLimitEtb')}
            {amountInput('Daily withdrawal cap', 'dailyWithdrawalLimitEtb')}
            {amountInput('Maximum single deposit', 'maxDepositPerTransactionEtb')}
            {amountInput('Maximum single withdrawal', 'maxWithdrawalPerTransactionEtb')}
            {amountInput('High-value approval threshold (Super Admin only)', 'highValueApprovalThresholdEtb')}
          </div>
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <h2 className="font-bold text-sm">Scheduled maintenance</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-[11px] text-slate-600">Start<input type="datetime-local" className={inputClass} value={toLocalDateTime(ops.maintenanceStartAt)} onChange={(e) => setOps((p) => ({ ...p, maintenanceStartAt: e.target.value ? toIso(e.target.value) : null }))}/></label>
              <label className="text-[11px] text-slate-600">End<input type="datetime-local" className={inputClass} value={toLocalDateTime(ops.maintenanceEndAt)} onChange={(e) => setOps((p) => ({ ...p, maintenanceEndAt: e.target.value ? toIso(e.target.value) : null }))}/></label>
            </div>
            <p className="text-[11px] text-slate-500">Both dates are required. The maintenance window activates automatically at the start time and ends automatically.</p>
          </div>
          <div className="border-t border-slate-100 pt-3 space-y-2">
            <h2 className="font-bold text-sm">Scheduled customer announcement</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-[11px] text-slate-600">Display from<input type="datetime-local" className={inputClass} value={toLocalDateTime(ops.announcementStartAt)} onChange={(e) => setOps((p) => ({ ...p, announcementStartAt: e.target.value ? toIso(e.target.value) : null }))}/></label>
              <label className="text-[11px] text-slate-600">Display until<input type="datetime-local" className={inputClass} value={toLocalDateTime(ops.announcementEndAt)} onChange={(e) => setOps((p) => ({ ...p, announcementEndAt: e.target.value ? toIso(e.target.value) : null }))}/></label>
            </div>
            <label className="block text-[11px] font-semibold text-slate-600">Announcement image (PNG/JPG/WEBP)<input type="file" accept="image/png,image/jpeg,image/webp" className="mt-1 block w-full text-xs" onChange={(e) => void uploadAnnouncement(e.target.files?.[0])}/></label>
            {announcementImage && <p className="text-[11px] text-emerald-700">New image selected. Save to upload and publish.</p>}
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={ops.transactionReviewFlagsEnabled !== false} onChange={(e) => setOps((p) => ({ ...p, transactionReviewFlagsEnabled: e.target.checked }))}/> Enable suspicious transaction review queue</label>
          </div>
          <button className={buttonClass} disabled={busy || !has('operations.manage')}>Save operations settings</button>
          {!has('operations.manage') && <p className="text-[11px] text-slate-500">View-only permission. Ask the Super Admin for operations.manage.</p>}
        </form>
      )}

      {tab === 'reports' && has('reports.view') && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div><h2 className="font-bold text-sm">Platform reports</h2><p className="text-[11px] text-slate-500">Date range is calculated using UTC calendar days.</p></div>
            <select className={inputClass + ' max-w-36'} value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}><option value="daily">Today</option><option value="weekly">Last 7 days</option><option value="monthly">This month</option></select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {Object.entries(report || {}).filter(([key]) => key !== 'period' && key !== 'from').map(([key,value]) => <div key={key} className="rounded-xl border border-slate-100 bg-slate-50 p-3"><p className="text-[10px] text-slate-500">{key.replace(/([A-Z])/g,' $1')}</p><p className="mt-1 font-mono font-bold text-sm text-slate-950">{typeof value === 'number' && key.toLowerCase().includes('etb') ? value.toLocaleString() + ' ETB' : String(value)}</p></div>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={secondaryClass} type="button" onClick={() => void exportReport('deposits')}>Export deposits CSV</button>
            <button className={secondaryClass} type="button" onClick={() => void exportReport('withdrawals')}>Export withdrawals CSV</button>
            <button className={secondaryClass} type="button" onClick={() => void exportReport('customers')}>Export registrations CSV</button>
            <button className={secondaryClass} type="button" onClick={() => void exportReport('commissions')}>Export commissions CSV</button>
            <button className={secondaryClass} type="button" onClick={() => void exportReport('plan-sales')}>Export VIP plan sales CSV</button>
            <button className={secondaryClass} type="button" onClick={() => void exportReport('welfare-sales')}>Export Welfare sales CSV</button>
          </div>
        </div>
      )}

      {tab === 'flags' && has('transactions.view') && (
        <div className="space-y-3">
          {has('transactions.flag') && <form onSubmit={createFlag} className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <h2 className="font-bold text-sm">Flag a transaction</h2>
            <div className="grid grid-cols-2 gap-2">
              <select className={inputClass} value={flagType} onChange={(e) => setFlagType(e.target.value as typeof flagType)}><option value="deposit">Deposit</option><option value="withdrawal">Withdrawal</option><option value="wallet">Wallet transaction</option></select>
              <select className={inputClass} value={flagSeverity} onChange={(e) => setFlagSeverity(e.target.value as typeof flagSeverity)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option><option value="critical">Critical</option></select>
            </div>
            <input className={inputClass} value={flagTransactionId} onChange={(e) => setFlagTransactionId(e.target.value)} placeholder="Transaction ID" required/>
            <textarea className={inputClass} value={flagNote} onChange={(e) => setFlagNote(e.target.value)} placeholder="Reason / review note (5–500 characters)" minLength={5} maxLength={500} required/>
            <button className={buttonClass} disabled={busy}>Add to review queue</button>
          </form>}
          <div className="flex items-center justify-between gap-2"><h2 className="font-bold text-sm">Review queue</h2><select className={inputClass + ' max-w-40'} value={flagStatus} onChange={(e) => setFlagStatus(e.target.value as typeof flagStatus)}><option>All</option><option>Open</option><option>Under Review</option><option>Resolved</option></select></div>
          {flags.map((flag) => <div key={flag.id} className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-xs">{flag.type.toUpperCase()} · {flag.transactionId}</p><span className="text-[10px] font-bold uppercase text-amber-700">{flag.severity}</span></div>
            <p className="text-xs text-slate-700">{flag.note}</p>
            <p className="text-[10px] text-slate-500">Customer {flag.userId} · {flag.createdAt} · {flag.createdBy}</p>
            {has('transactions.flag') && <select className={inputClass} value={flag.status} onChange={(e) => void changeFlag(flag.id,e.target.value as AdminTransactionFlag['status'])}><option>Open</option><option>Under Review</option><option>Resolved</option></select>}
          </div>)}
          {flags.length===0 && <p className="text-xs text-slate-500">No flagged transactions in this view.</p>}
        </div>
      )}

      {tab === 'wallet' && has('wallet.adjust') && isSuperAdmin && (
        <form onSubmit={adjustWallet} className="rounded-2xl border border-amber-200 bg-white p-4 space-y-3">
          <h2 className="font-bold text-sm">Super Admin wallet adjustment</h2>
          <p className="text-[11px] leading-5 text-slate-600">Positive values add funds. Negative values remove funds. Every adjustment is written atomically to the wallet ledger and audit log; the balance cannot become negative. Verify the customer and amount before submitting.</p>
          <input className={inputClass} value={walletUserId} onChange={(e) => setWalletUserId(e.target.value)} placeholder="Customer ID (from Customer Management)" required/>
          <input className={inputClass} type="number" step="0.01" value={walletAmount} onChange={(e) => setWalletAmount(e.target.value)} placeholder="Signed amount, e.g. 100 or -50" required/>
          <textarea className={inputClass} value={walletReason} onChange={(e) => setWalletReason(e.target.value)} placeholder="Mandatory reason (5–500 characters)" minLength={5} maxLength={500} required/>
          <button className={buttonClass} disabled={busy}>Apply audited adjustment</button>
        </form>
      )}

      {tab === 'security' && has('security.view') && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div><h2 className="font-bold text-sm">Administrator sessions</h2><p className="text-[11px] text-slate-500">Login time, session expiry and revocation. Revoking a session signs that Admin out.</p></div>
          {sessions.map((session) => <div key={session.id} className="rounded-xl border border-slate-100 p-3 flex flex-wrap items-center justify-between gap-2">
            <div><p className="font-semibold text-xs">{session.username} {session.isCurrent && <span className="text-blue-700">(current session)</span>}</p><p className="text-[10px] text-slate-500">Login: {session.lastLoginAt} · Expires: {session.expiresAt}</p><p className="text-[10px] text-slate-500">{session.revokedAt ? 'Revoked' : session.isActive ? 'Active' : 'Expired'}</p></div>
            {isSuperAdmin && <button type="button" className={secondaryClass} disabled={!session.isActive || session.isCurrent} onClick={() => void revokeSession(session)}>Revoke session</button>}
          </div>)}
          {sessions.length===0 && <p className="text-xs text-slate-500">No administrator sessions found.</p>}
          {!isSuperAdmin && <p className="text-[11px] text-slate-500">Session revocation is reserved for the Super Admin.</p>}
        </div>
      )}
    </section>
  );
};
