import { useCallback, useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthView } from './components/AuthView';
import { BrandLogo } from './components/BrandLogo';
import { CustomerBottomNav } from './components/CustomerBottomNav';
import { CustomerModals } from './components/CustomerModals';
import { HomeView } from './components/HomeView';
import { MeView } from './components/MeView';
import { PurchasedView } from './components/PurchasedView';
import { RegistrationTermsView } from './components/RegistrationTermsView';
import { TeamView } from './components/TeamView';
import {
  apiAcceptTerms,
  apiDailyCheckIn,
  apiGetMe,
  apiGetPublicPaymentSettings,
  apiGetSession,
  apiLogout,
  apiSaveBankAccount,
  clearAuthToken,
  setAuthToken,
} from './services/api';
import {
  ActiveModal,
  AuthSessionUser,
  BankAccountInfo,
  CustomerProfilePayload,
  CustomerTab,
  PaymentSettings,
} from './types/zentro';
import {
  extractReferralCodeFromSearch,
  FALLBACK_FINANCIAL_RULES,
} from './utils/zentroLogic';

const DEFAULT_PUBLIC_SETTINGS: PaymentSettings = {
  depositMethods: [],
  withdrawalMethods: [],
  withdrawalStartHour: 8,
  withdrawalEndHour: 20,
  enforceWithdrawalHours: false,
  withdrawalScheduleNote: '',
  ...FALLBACK_FINANCIAL_RULES,
  commissionBase: 'none',
  updatedAt: '',
  depositsEnabled: true,
  withdrawalsEnabled: true,
  giftCodesEnabled: true,
  dailyCheckInEnabled: true,
  registrationBonusEnabled: true,
  commissionsEnabled: true,
  registrationEnabled: true,
  maintenanceMode: false,
  maintenanceMessage: '',
  announcementEnabled: false,
  announcementTitle: '',
  announcementMessage: '',
  enabledVipPlans: {},
  enabledWelfarePlans: {},
};

export default function App() {
  const [initialReferralCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return extractReferralCodeFromSearch(window.location.search);
  });

  const [sessionUser, setSessionUser] = useState<AuthSessionUser | null>(null);
  const [customerProfile, setCustomerProfile] =
    useState<CustomerProfilePayload | null>(null);
  const [publicSettings, setPublicSettings] =
    useState<PaymentSettings>(DEFAULT_PUBLIC_SETTINGS);
  const [customerTab, setCustomerTab] = useState<CustomerTab>('home');
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [restoringSession, setRestoringSession] = useState(true);
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);

  const refreshCustomerProfile = useCallback(async () => {
    const data = await apiGetMe();
    setCustomerProfile(data);
    setPublicSettings(data.paymentSettings);
  }, []);

  const waitingForCustomerProfile = sessionUser?.role === 'customer' && !customerProfile;
  useEffect(() => {
    if (!restoringSession && !loadingProfile && !waitingForCustomerProfile) {
      setLoadingTimedOut(false);
      return;
    }
    setLoadingTimedOut(false);
    const timeoutId = window.setTimeout(() => setLoadingTimedOut(true), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [restoringSession, loadingProfile, waitingForCustomerProfile]);

  const loadingScreen = (
    <div className="min-h-screen bg-white flex items-center justify-center p-4">
      <div className="w-full max-w-xs rounded-2xl border border-slate-200 bg-white px-4 py-4 text-center shadow-sm">
        {loadingTimedOut ? (
          <>
            <p className="text-xs font-semibold text-slate-800">Loading exceeded 5 seconds.</p>
            <p className="mt-1 text-[11px] text-slate-500">Check your connection and retry.</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-3 min-h-[38px] rounded-lg bg-blue-700 px-4 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </>
        ) : (
          <div role="status" className="flex items-center justify-center gap-2">
            <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-blue-700" />
            <span className="text-xs font-medium text-slate-600">Loading...</span>
          </div>
        )}
      </div>
    </div>
  );


  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [settingsRes, sessionRes] = await Promise.all([
          apiGetPublicPaymentSettings().catch(() => null),
          apiGetSession().catch(() => ({ authenticated: false as const })),
        ]);
        if (!active) return;
        if (settingsRes) {
          setPublicSettings(settingsRes);
        }
        if (sessionRes.authenticated) {
          setAuthToken(sessionRes.token);
          setSessionUser(sessionRes.user);
          if (sessionRes.user.role === 'customer' && !settingsRes?.maintenanceMode) {
            setLoadingProfile(true);
            try {
              await refreshCustomerProfile();
            } finally {
              if (active) setLoadingProfile(false);
            }
          }
        }
      } finally {
        if (active) setRestoringSession(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshCustomerProfile]);

  const handleAuthSuccess = async (user: AuthSessionUser) => {
    setSessionUser(user);
    setCustomerTab('home');
    setActiveModal(null);
    if (user.role === 'customer') {
      setLoadingProfile(true);
      try {
        await refreshCustomerProfile();
      } finally {
        setLoadingProfile(false);
      }
    }
  };

  // Refresh platform controls as well as customer account data while signed in.
  // This lets live maintenance/announcement/feature switches reach already-open sessions.
  useEffect(() => {
    if (!sessionUser || sessionUser.role !== 'customer') return;
    const refreshRuntimeSettings = async () => {
      const settings = await apiGetPublicPaymentSettings();
      setPublicSettings(settings);
      if (settings.maintenanceMode) {
        setCustomerProfile((current) => current ? {
          ...current,
          paymentSettings: settings,
          vipPlans: settings.vipPlans,
          welfarePlans: settings.welfarePlans ?? [],
        } : current);
      } else {
        await refreshCustomerProfile();
      }
    };
    const id = window.setInterval(() => {
      refreshRuntimeSettings().catch(() => {
        // Ignore background polling errors; the next poll retries.
      });
    }, 15000);
    return () => window.clearInterval(id);
  }, [sessionUser, refreshCustomerProfile]);

  const handleLogout = async () => {
    await apiLogout().catch(() => {
      // Ignore network error on logout; clear client state either way
    });
    clearAuthToken();
    setSessionUser(null);
    setCustomerProfile(null);
    setActiveModal(null);
    setCustomerTab('home');
  };

  const handleAcceptTerms = async () => {
    await apiAcceptTerms();
    await refreshCustomerProfile();
  };

  const handleDailyCheckIn = async (): Promise<{ ok: boolean; message: string }> => {
    try {
      const res = await apiDailyCheckIn();
      await refreshCustomerProfile();
      return { ok: true, message: `+${res.rewardEtb} ETB claimed!` };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  };

  const handleSaveBankAccount = async (account: BankAccountInfo) => {
    const saved = await apiSaveBankAccount(account);
    // Update the UI as soon as the backend confirms the write. Refresh the rest
    // of the profile in the background so a bank-account save does not wait for
    // every dashboard query to finish.
    setCustomerProfile((current) =>
      current
        ? { ...current, user: { ...current.user, bankAccount: saved.bankAccount } }
        : current
    );
    void refreshCustomerProfile().catch(() => undefined);
  };

  const handleChangeCustomerTab = (tab: CustomerTab) => {
    setCustomerTab(tab);
    window.scrollTo({ top: 0 });
  };

  // Restoring persistent session before showing login
  if (restoringSession) return loadingScreen;

  // Unauthenticated -> Centered Logo + Shared Auth Box
  if (!sessionUser) {
    return (
      <AuthView
        registrationBonusEtb={publicSettings.registrationBonusEnabled === false ? 0 : publicSettings.registrationBonusEtb}
        registrationEnabled={publicSettings.registrationEnabled !== false && !publicSettings.maintenanceMode}
        maintenanceMode={publicSettings.maintenanceMode === true}
        maintenanceMessage={publicSettings.maintenanceMessage}
        initialReferralCode={initialReferralCode}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  // Role-Based Admin Access
  if (sessionUser.role === 'admin') {
    return <AdminDashboard currentUser={sessionUser} onLogout={handleLogout} />;
  }

  if (publicSettings.maintenanceMode) {
    return (
      <div className="min-h-screen bg-white text-slate-950 flex items-center justify-center px-4 py-10">
        <section className="w-full max-w-md rounded-3xl border border-amber-200 bg-white p-6 text-center shadow-sm space-y-3">
          <BrandLogo size="lg" />
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
            <Bell className="h-7 w-7" />
          </div>
          <h1 className="font-display text-xl font-bold">ZENTRO is under maintenance</h1>
          <p className="text-sm leading-6 text-slate-600">
            {publicSettings.maintenanceMessage || 'Customer services are temporarily unavailable. Please check back soon.'}
          </p>
          <button type="button" onClick={handleLogout} className="min-h-[42px] rounded-xl border border-slate-200 px-5 text-xs font-semibold text-slate-700">
            Sign out
          </button>
        </section>
      </div>
    );
  }

  // Loading customer profile
  if (loadingProfile || !customerProfile) return loadingScreen;

  // Mandatory Registration Terms Gate
  if (!customerProfile.user.termsAccepted) {
    return (
      <RegistrationTermsView
        settings={customerProfile.paymentSettings}
        mode="mandatory"
        onAccept={handleAcceptTerms}
      />
    );
  }

  const unreadNotifications = customerProfile.notifications.filter(
    (n) => !n.isRead
  ).length;
  const vipPlans = customerProfile.vipPlans;
  const welfareEnrollments = customerProfile.welfareEnrollments ?? [];
  const totalPurchasedCount =
    customerProfile.purchasedPlans.length + welfareEnrollments.length;
  const welfareVaultEtb = welfareEnrollments
    .filter((w) => w.status === 'Active')
    .reduce((sum, w) => sum + w.accumulatedEtb, 0);

  return (
    <div className="min-h-screen bg-white text-slate-950 pb-24">
      {publicSettings.announcementEnabled && publicSettings.announcementMessage && (
        <div role="status" className="border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-center">
          <p className="text-xs font-bold text-amber-950">{publicSettings.announcementTitle || 'ZENTRO Announcement'}</p>
          <p className="mt-0.5 text-[11px] leading-5 text-amber-900">{publicSettings.announcementMessage}</p>
          {publicSettings.announcementImageUrl && <img src={publicSettings.announcementImageUrl} alt="ZENTRO announcement" className="mx-auto mt-2 max-h-44 w-full max-w-xl rounded-xl object-contain" />}
        </div>
      )}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-amber-200/80 px-4 py-2.5">
        <div className="mx-auto max-w-5xl flex items-center justify-between gap-4">
          <BrandLogo size="sm" showTagline />

          <div className="flex items-center gap-3 min-w-0">
            <span className="hidden sm:block text-xs font-medium text-slate-700 truncate max-w-[160px]">
              {customerProfile.user.name}
            </span>
            <button
              type="button"
              onClick={() => setActiveModal({ type: 'notifications' })}
              aria-label={`Notifications (${unreadNotifications} unread)`}
              className="relative min-h-[40px] min-w-[40px] rounded-xl border border-amber-200 bg-amber-50/60 hover:bg-amber-100/70 text-slate-900 flex items-center justify-center cursor-pointer transition-colors shrink-0"
            >
              <Bell className="h-5 w-5 text-amber-700" />
              {unreadNotifications > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-700 text-white text-[10px] font-bold flex items-center justify-center">
                  {unreadNotifications > 99 ? '99+' : unreadNotifications}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-4 sm:py-5 space-y-4">
        {customerTab === 'home' && (
          <HomeView
            activeBroadcast={customerProfile.activeBroadcast}
            vipPlans={vipPlans}
            welfarePlans={customerProfile.welfarePlans}
            walletBalanceEtb={customerProfile.user.walletBalanceEtb}
            welfareVaultEtb={welfareVaultEtb}
            depositsEnabled={customerProfile.paymentSettings.depositsEnabled !== false}
            withdrawalsEnabled={customerProfile.paymentSettings.withdrawalsEnabled !== false}
            giftCodesEnabled={customerProfile.paymentSettings.giftCodesEnabled !== false}
            onOpenModal={setActiveModal}
          />
        )}

        {customerTab === 'purchased' && (
          <PurchasedView
            records={customerProfile.purchasedPlans}
            welfareEnrollments={welfareEnrollments}
            activities={customerProfile.activities}
            onRefreshMe={refreshCustomerProfile}
          />
        )}

        {customerTab === 'team' && (
          <TeamView
            currentUser={customerProfile.user}
            members={customerProfile.teamMembers}
            settings={customerProfile.paymentSettings}
          />
        )}

        {customerTab === 'me' && (
          <MeView
            currentUser={customerProfile.user}
            purchasedCount={totalPurchasedCount}
            welfareVaultEtb={welfareVaultEtb}
            checkInHistory={customerProfile.checkInHistory}
            deposits={customerProfile.deposits}
            withdrawals={customerProfile.withdrawals}
            settings={customerProfile.paymentSettings}
            onNavigateTab={handleChangeCustomerTab}
            onOpenModal={setActiveModal}
            onDailyCheckIn={handleDailyCheckIn}
            onSaveBankAccount={handleSaveBankAccount}
            onLogout={handleLogout}
          />
        )}
      </main>

      <CustomerBottomNav
        activeTab={customerTab}
        onChangeTab={handleChangeCustomerTab}
      />

      <CustomerModals
        modal={activeModal}
        currentUser={customerProfile.user}
        purchasedCount={totalPurchasedCount}
        settings={customerProfile.paymentSettings}
        notifications={customerProfile.notifications}
        onClose={() => setActiveModal(null)}
        onRefreshMe={refreshCustomerProfile}
      />
    </div>
  );
}
