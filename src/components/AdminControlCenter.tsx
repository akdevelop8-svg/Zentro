import React, { useEffect, useState } from 'react';
import { Check, Lock, Save, ShieldCheck, SlidersHorizontal, Users } from 'lucide-react';
import {
  apiAdminCreateStaff,
  apiAdminGetControlCenter,
  apiAdminStaff,
  apiAdminUpdateControlCenter,
  apiAdminUpdateStaff,
} from '../services/api';
import type {
  AdminControlSettings,
  AdminPermissionOption,
  AdminStaffAccount,
  PaymentSettings,
} from '../types/zentro';
import { VIP_PLANS, WELFARE_PLANS } from '../utils/zentroLogic';

interface AdminControlCenterProps {
  isSuperAdmin: boolean;
  canManageControls: boolean;
}

type ControlPaymentDraft = Pick<
  PaymentSettings,
  | 'minWithdrawalEtb'
  | 'minRechargeEtb'
  | 'withdrawalFeePercent'
  | 'registrationBonusEtb'
  | 'dailyCheckInEtb'
  | 'level1CommissionPercent'
  | 'level2CommissionPercent'
  | 'level3CommissionPercent'
>;

type StaffDraft = {
  is_active: boolean;
  permissions: string[];
  password: string;
};

const Toggle: React.FC<{
  label: string;
  description?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}> = ({ label, description, checked, onChange }) => (
  <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3">
    <span className="min-w-0">
      <span className="block text-xs font-semibold text-slate-950">{label}</span>
      {description && <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{description}</span>}
    </span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-blue-700' : 'bg-slate-300'}`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
    </button>
  </div>
);

const NumberField: React.FC<{
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  suffix?: string;
}> = ({ label, value, onChange, min = 0, max, suffix }) => (
  <label className="block space-y-1">
    <span className="block text-[11px] font-semibold text-slate-700">{label}</span>
    <span className="flex min-h-[42px] items-center rounded-xl border border-slate-200 bg-white px-3">
      <input
        type="number"
        min={min}
        max={max}
        step="0.01"
        value={Number.isFinite(value) ? value : 0}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full min-w-0 bg-transparent text-sm font-mono text-slate-950 outline-none"
      />
      {suffix && <span className="pl-2 text-[11px] font-semibold text-slate-500">{suffix}</span>}
    </span>
  </label>
);

const SectionHeading: React.FC<{ title: string; description?: string }> = ({ title, description }) => (
  <div className="space-y-0.5">
    <h2 className="font-display text-base font-bold text-slate-950">{title}</h2>
    {description && <p className="text-[11px] leading-4 text-slate-500">{description}</p>}
  </div>
);

export const AdminControlCenter: React.FC<AdminControlCenterProps> = ({ isSuperAdmin, canManageControls }) => {
  const [activeTab, setActiveTab] = useState<'controls' | 'staff'>('controls');
  const [controls, setControls] = useState<AdminControlSettings | null>(null);
  const [payment, setPayment] = useState<ControlPaymentDraft | null>(null);
  const [permissionCatalog, setPermissionCatalog] = useState<AdminPermissionOption[]>([]);
  const [staff, setStaff] = useState<AdminStaffAccount[]>([]);
  const [staffTotal, setStaffTotal] = useState(0);
  const [staffDrafts, setStaffDrafts] = useState<Record<string, StaffDraft>>({});
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPermissions, setNewPermissions] = useState<string[]>(['dashboard.view']);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const tell = (ok: boolean, text: string) => {
    setNotice({ ok, text });
  };

  const loadStaff = async () => {
    if (!isSuperAdmin) return;
    const result = await apiAdminStaff();
    setStaff(result.staff);
    setStaffTotal(result.total);
    setPermissionCatalog(result.permissionCatalog);
    setStaffDrafts(Object.fromEntries(result.staff.map((item) => [
      item.id,
      { is_active: item.is_active, permissions: item.permissions || [], password: '' },
    ])));
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        const result = await apiAdminGetControlCenter();
        if (!mounted) return;
        setControls(result.controls);
        setPayment({
          minWithdrawalEtb: result.paymentSettings.minWithdrawalEtb,
          minRechargeEtb: result.paymentSettings.minRechargeEtb,
          withdrawalFeePercent: result.paymentSettings.withdrawalFeePercent,
          registrationBonusEtb: result.paymentSettings.registrationBonusEtb,
          dailyCheckInEtb: result.paymentSettings.dailyCheckInEtb,
          level1CommissionPercent: result.paymentSettings.level1CommissionPercent,
          level2CommissionPercent: result.paymentSettings.level2CommissionPercent,
          level3CommissionPercent: result.paymentSettings.level3CommissionPercent,
        });
        setPermissionCatalog(result.permissionCatalog);
        if (isSuperAdmin) await loadStaff();
      } catch (error) {
        if (mounted) tell(false, (error as Error).message);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [isSuperAdmin]);

  const setFlag = (key: keyof AdminControlSettings, value: boolean) => {
    setControls((current) => current ? { ...current, [key]: value } : current);
  };

  const setPlanFlag = (group: 'vipPlans' | 'welfarePlans', id: string, value: boolean) => {
    setControls((current) => current ? {
      ...current,
      [group]: { ...current[group], [id]: value },
    } : current);
  };

  const setPaymentValue = (key: keyof ControlPaymentDraft, value: number) => {
    setPayment((current) => current ? { ...current, [key]: value } : current);
  };

  const handleSaveControls = async () => {
    if (!controls || !payment) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await apiAdminUpdateControlCenter({ controls, paymentSettings: payment });
      setControls(result.controls);
      setPayment({
        minWithdrawalEtb: result.paymentSettings.minWithdrawalEtb,
        minRechargeEtb: result.paymentSettings.minRechargeEtb,
        withdrawalFeePercent: result.paymentSettings.withdrawalFeePercent,
        registrationBonusEtb: result.paymentSettings.registrationBonusEtb,
        dailyCheckInEtb: result.paymentSettings.dailyCheckInEtb,
        level1CommissionPercent: result.paymentSettings.level1CommissionPercent,
        level2CommissionPercent: result.paymentSettings.level2CommissionPercent,
        level3CommissionPercent: result.paymentSettings.level3CommissionPercent,
      });
      tell(true, 'Platform controls saved. Changes are active immediately.');
    } catch (error) {
      tell(false, (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const toggleNewPermission = (permission: string) => {
    setNewPermissions((current) => current.includes(permission)
      ? current.filter((item) => item !== permission)
      : [...current, permission]);
  };

  const handleCreateStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await apiAdminCreateStaff({
        username: newUsername.trim().toLowerCase(),
        password: newPassword,
        permissions: newPermissions,
      });
      setNewUsername('');
      setNewPassword('');
      setNewPermissions(['dashboard.view']);
      await loadStaff();
      tell(true, 'Staff Admin account created.');
    } catch (error) {
      tell(false, (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const updateStaffDraft = (id: string, patch: Partial<StaffDraft>) => {
    setStaffDrafts((current) => ({
      ...current,
      [id]: { ...current[id], ...patch },
    }));
  };

  const handleSaveStaff = async (item: AdminStaffAccount) => {
    const draft = staffDrafts[item.id];
    if (!draft) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiAdminUpdateStaff(item.id, {
        is_active: draft.is_active,
        permissions: draft.permissions,
        ...(draft.password.trim() ? { password: draft.password } : {}),
      });
      await loadStaff();
      tell(true, `Staff Admin ${item.username} updated.`);
    } catch (error) {
      tell(false, (error as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Loading Control Center...</div>;
  }

  if (!controls || !payment) {
    return <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">{notice?.text || 'Control Center could not be loaded.'}</div>;
  }

  const panelClass = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4";
  const renderPermissionOptions = (selected: string[], onToggle: (permission: string) => void) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
      {permissionCatalog.map((permission) => (
        <label key={permission.key} className="flex items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] text-slate-700">
          <input
            type="checkbox"
            checked={selected.includes(permission.key)}
            onChange={() => onToggle(permission.key)}
            disabled={permission.key === 'dashboard.view'}
            className="mt-0.5 accent-blue-700"
          />
          <span>{permission.label}</span>
        </label>
      ))}
    </div>
  );

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-950">Admin Control Center</h1>
          <p className="text-xs sm:text-sm text-slate-600">Manage website availability, plans, payment access, rewards, commissions, and staff access without code changes.</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
          <ShieldCheck className="h-4 w-4" /> Live platform controls
        </span>
      </div>

      {notice && (
        <div role="status" className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${notice.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {notice.text}
        </div>
      )}

      {isSuperAdmin && (
        <div className="flex flex-wrap gap-2 rounded-xl bg-slate-100 p-1">
          <button type="button" onClick={() => setActiveTab('controls')} className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold inline-flex items-center gap-2 ${activeTab === 'controls' ? 'bg-white text-blue-800 shadow-xs' : 'text-slate-600'}`}>
            <SlidersHorizontal className="h-4 w-4" /> Platform Controls
          </button>
          <button type="button" onClick={() => setActiveTab('staff')} className={`min-h-[38px] rounded-lg px-4 text-xs font-semibold inline-flex items-center gap-2 ${activeTab === 'staff' ? 'bg-white text-blue-800 shadow-xs' : 'text-slate-600'}`}>
            <Users className="h-4 w-4" /> Staff Admins ({staffTotal}/10)
          </button>
        </div>
      )}

      {(activeTab === 'controls' || !isSuperAdmin) && (
        <fieldset disabled={!canManageControls} className="min-w-0 space-y-4 disabled:opacity-90">
        {!canManageControls && <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">You have read-only access to these controls. A Super Admin must grant the Platform Control permission to make changes.</p>}
        <div className="space-y-4">
          <div className={panelClass}>
            <SectionHeading title="Website and Access" description="These switches take effect on the server as well as on the customer website." />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Toggle label="Customer Registration" description="Allow or pause new customer sign-ups." checked={controls.registrationEnabled} onChange={(v) => setFlag('registrationEnabled', v)} />
              <Toggle label="Maintenance Mode" description="Temporarily block customer actions and show the maintenance notice." checked={controls.maintenanceMode} onChange={(v) => setFlag('maintenanceMode', v)} />
              <Toggle label="Deposit / Recharge" description="Allow customers to submit new deposit requests." checked={controls.depositsEnabled} onChange={(v) => setFlag('depositsEnabled', v)} />
              <Toggle label="Withdrawal" description="Allow eligible customers to request withdrawals." checked={controls.withdrawalsEnabled} onChange={(v) => setFlag('withdrawalsEnabled', v)} />
            </div>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-700">Maintenance Message</span>
              <textarea rows={2} value={controls.maintenanceMessage} onChange={(e) => setControls((current) => current ? { ...current, maintenanceMessage: e.target.value } : current)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900" placeholder="Message shown while maintenance is active" />
            </label>
          </div>

          <div className={panelClass}>
            <SectionHeading title="Daily VIP Plan Visibility" description="Disable a plan to hide it and stop new purchases. Existing purchases and daily claims remain untouched." />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {VIP_PLANS.map((plan) => (
                <Toggle key={plan.id} label={`${plan.tier} · ${plan.investmentEtb.toLocaleString()} ETB`} description={`${plan.dailyIncomeEtb.toLocaleString()} ETB per day · ${plan.cycleDays} days`} checked={controls.vipPlans[plan.id] !== false} onChange={(v) => setPlanFlag('vipPlans', plan.id, v)} />
              ))}
            </div>
          </div>

          <div className={panelClass}>
            <SectionHeading title="Welfare Plan Visibility" description="Disabled plans disappear from the customer plan list. Current Welfare vaults keep working." />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {WELFARE_PLANS.map((plan) => (
                <Toggle key={plan.id} label={`Welfare ${plan.name} · ${plan.investmentEtb.toLocaleString()} ETB`} description={`${plan.dailyAmountEtb.toLocaleString()} ETB per day · ${plan.durationDays} days`} checked={controls.welfarePlans[plan.id] !== false} onChange={(v) => setPlanFlag('welfarePlans', plan.id, v)} />
              ))}
            </div>
          </div>

          <div className={panelClass}>
            <SectionHeading title="Rewards, Gift Codes, and Commission" description="Turn each customer reward or referral feature on or off independently." />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Toggle label="Gift Code Redemption" description="Keep existing codes, but block customer redemption while disabled." checked={controls.giftCodesEnabled} onChange={(v) => setFlag('giftCodesEnabled', v)} />
              <Toggle label="Daily Check-in" description="Customers cannot claim a daily reward while disabled." checked={controls.dailyCheckInEnabled} onChange={(v) => setFlag('dailyCheckInEnabled', v)} />
              <Toggle label="Registration Bonus" description="New accounts can register without receiving the bonus." checked={controls.registrationBonusEnabled} onChange={(v) => setFlag('registrationBonusEnabled', v)} />
              <Toggle label="Referral Commissions" description="Stops new verified-deposit commissions; prior credits are not reversed." checked={controls.commissionsEnabled} onChange={(v) => setFlag('commissionsEnabled', v)} />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <NumberField label="Registration Bonus" value={payment.registrationBonusEtb} onChange={(v) => setPaymentValue('registrationBonusEtb', v)} suffix="ETB" />
              <NumberField label="Daily Check-in Reward" value={payment.dailyCheckInEtb} onChange={(v) => setPaymentValue('dailyCheckInEtb', v)} suffix="ETB" />
              <NumberField label="Level 1 Commission" value={payment.level1CommissionPercent} onChange={(v) => setPaymentValue('level1CommissionPercent', v)} max={100} suffix="%" />
              <NumberField label="Level 2 Commission" value={payment.level2CommissionPercent} onChange={(v) => setPaymentValue('level2CommissionPercent', v)} max={100} suffix="%" />
              <NumberField label="Level 3 Commission" value={payment.level3CommissionPercent} onChange={(v) => setPaymentValue('level3CommissionPercent', v)} max={100} suffix="%" />
            </div>
          </div>

          <div className={panelClass}>
            <SectionHeading title="Deposit and Withdrawal Limits" description="The existing Payment Settings page and these controls stay synchronized." />
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <NumberField label="Minimum Deposit" value={payment.minRechargeEtb} onChange={(v) => setPaymentValue('minRechargeEtb', v)} suffix="ETB" />
              <NumberField label="Minimum Withdrawal" value={payment.minWithdrawalEtb} onChange={(v) => setPaymentValue('minWithdrawalEtb', v)} suffix="ETB" />
              <NumberField label="Withdrawal Fee" value={payment.withdrawalFeePercent} onChange={(v) => setPaymentValue('withdrawalFeePercent', v)} max={99.99} suffix="%" />
            </div>
          </div>

          <div className={panelClass}>
            <SectionHeading title="Customer Announcement" description="Show a notice on the customer website without sending a full broadcast notification." />
            <Toggle label="Show Announcement Banner" description="Display the message at the top of customer pages." checked={controls.announcementEnabled} onChange={(v) => setFlag('announcementEnabled', v)} />
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-700">Announcement Title</span>
              <input value={controls.announcementTitle} onChange={(e) => setControls((current) => current ? { ...current, announcementTitle: e.target.value } : current)} className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs" />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-700">Announcement Message</span>
              <textarea rows={3} value={controls.announcementMessage} onChange={(e) => setControls((current) => current ? { ...current, announcementMessage: e.target.value } : current)} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs" />
            </label>
          </div>

          <div className="flex justify-end">
            <button type="button" onClick={() => void handleSaveControls()} disabled={saving} className="min-h-[44px] rounded-xl bg-blue-700 px-5 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60 inline-flex items-center gap-2">
              <Save className="h-4 w-4" /> {saving ? 'Saving...' : 'Save All Platform Controls'}
            </button>
          </div>
        </div>
        </fieldset>
      )}

      {isSuperAdmin && activeTab === 'staff' && (
        <div className="space-y-4">
          <div className={panelClass}>
            <SectionHeading title="Create Staff Admin" description="Up to 10 additional administrator accounts. The original Super Admin login and access are unchanged." />
            <form onSubmit={handleCreateStaff} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700">Admin Username</span>
                  <input required minLength={3} maxLength={30} autoComplete="off" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="e.g. finance_admin" className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-sm" />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700">Temporary Password (10+ characters)</span>
                  <input required minLength={10} type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3 text-sm" />
                </label>
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-slate-700">Permissions</p>
                {renderPermissionOptions(newPermissions, toggleNewPermission)}
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-slate-500">Dashboard access is always included. Do not share the Super Admin password.</p>
                <button type="submit" disabled={saving || staffTotal >= 10} className="min-h-[40px] rounded-xl bg-blue-700 px-4 text-xs font-bold text-white disabled:opacity-50">Create Admin</button>
              </div>
              {staffTotal >= 10 && <p className="text-[11px] font-semibold text-amber-800">The maximum of 10 Staff Admin accounts has been reached.</p>}
            </form>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <SectionHeading title={`Staff Admin Accounts (${staffTotal}/10)`} description="Disable access or change permissions any time. Each change is written to the existing Admin Activity Log." />
              <button type="button" onClick={() => void loadStaff()} className="text-xs font-semibold text-blue-700 underline">Refresh</button>
            </div>
            {staff.length === 0 ? (
              <div className={panelClass}><p className="text-xs text-slate-500">No Staff Admin accounts have been created yet.</p></div>
            ) : staff.map((item) => {
              const draft = staffDrafts[item.id];
              if (!draft) return null;
              return (
                <article key={item.id} className={panelClass}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-800"><Users className="h-4 w-4" /></span>
                      <div>
                        <h3 className="text-sm font-bold text-slate-950">{item.username}</h3>
                        <p className="text-[10px] text-slate-500">Created by {item.created_by} · Last login: {item.last_login_at ? new Date(item.last_login_at).toLocaleString() : 'Never'}</p>
                      </div>
                    </div>
                    <Toggle label={draft.is_active ? 'Account Active' : 'Account Disabled'} checked={draft.is_active} onChange={(v) => updateStaffDraft(item.id, { is_active: v })} />
                  </div>
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold text-slate-700">Assigned Permissions</p>
                    {renderPermissionOptions(draft.permissions, (permission) => updateStaffDraft(item.id, {
                      permissions: draft.permissions.includes(permission)
                        ? draft.permissions.filter((key) => key !== permission)
                        : [...draft.permissions, permission],
                    }))}
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700">Reset password (optional)</span>
                    <input type="password" minLength={10} autoComplete="new-password" value={draft.password} onChange={(e) => updateStaffDraft(item.id, { password: e.target.value })} placeholder="Leave blank to keep current password" className="w-full min-h-[40px] rounded-xl border border-slate-200 px-3 text-xs" />
                  </label>
                  <div className="flex justify-end">
                    <button type="button" onClick={() => void handleSaveStaff(item)} disabled={saving} className="min-h-[40px] rounded-xl border border-blue-700 px-4 text-xs font-semibold text-blue-800 hover:bg-blue-50 disabled:opacity-50">
                      Save {item.username}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
