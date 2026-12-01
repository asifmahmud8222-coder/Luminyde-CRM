"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity, Bell, Check, CheckSquare2, ChevronDown, CircleDollarSign, CircleHelp, Command, FileUp, FolderKanban, LayoutDashboard, LogOut, Menu, Plus, Search, Settings2, SlidersHorizontal, UsersRound, X } from "lucide-react";
import { useCRM, type PasswordSetupMode } from "@/components/crm-provider";
import { Avatar, Button, Input } from "@/components/ui";
import { LeadFormDialog } from "@/components/lead-form-dialog";
import { WorkspaceSettingsDialog } from "@/components/workspace-settings-dialog";

const navItems = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/leads", label: "All leads", icon: UsersRound },
  { href: "/tasks", label: "Tasks", icon: CheckSquare2 },
  { href: "/revenue", label: "Revenue", icon: CircleDollarSign },
  { href: "/management", label: "Management", icon: FolderKanban },
  { href: "/import", label: "Import data", icon: FileUp },
  { href: "/settings", label: "Settings", icon: Settings2 },
];

function SignInScreen({ defaultResetMode = false }: { defaultResetMode?: boolean }) {
  const { signIn, requestPasswordReset, authNotice, clearAuthNotice } = useCRM();
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "forgot">(defaultResetMode ? "forgot" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  async function submitSignIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    clearAuthNotice();
    try {
      await signIn(email, password);
      router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function submitForgotPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    clearAuthNotice();
    try {
      await requestPasswordReset(email);
      setSuccess(`If an account exists for ${email.trim()}, a password reset link has been sent. Open the link in this browser to choose a new password.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send the password reset email.");
    } finally {
      setBusy(false);
    }
  }

  function switchMode(next: "signin" | "forgot") {
    setMode(next);
    setError("");
    setSuccess("");
    clearAuthNotice();
  }

  if (mode === "forgot") {
    return (
      <main className="auth-screen">
        <form className="auth-card" onSubmit={submitForgotPassword}>
          <img src="/luminyde-logo.png" alt="Luminyde" width={152} height={34} className="auth-logo" />
          <div className="eyebrow">PASSWORD RECOVERY</div>
          <h1>Reset password</h1>
          <p>Enter your CRM email address and we will send you a password reset link.</p>
          <label className="form-field">
            <span>Email address</span>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="you@company.com" />
          </label>
          {authNotice && (
            <div className={authNotice.tone === "error" ? "form-error" : "auth-success"}>{authNotice.text}</div>
          )}
          {error && <div className="form-error">{error}</div>}
          {success && <div className="auth-success"><Check size={14} /><span>{success}</span></div>}
          <Button variant="primary" className="auth-submit" disabled={busy}>
            {busy ? "Sending link…" : "Send reset link"}
          </Button>
          <button
            type="button"
            className="auth-link-button"
            onClick={() => {
              switchMode("signin");
              if (defaultResetMode) router.replace("/");
            }}
          >
            Back to sign in
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submitSignIn}>
        <img src="/luminyde-logo.png" alt="Luminyde" width={152} height={34} className="auth-logo" />
        <div className="eyebrow">TEAM WORKSPACE</div>
        <h1>Welcome back</h1>
        <p>Sign in with your team account to continue to the CRM.</p>
        <label className="form-field">
          <span>Email address</span>
          <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
        </label>
        <div className="form-field">
          <div className="auth-field-head">
            <span>Password</span>
            <button type="button" className="auth-link-inline" onClick={() => switchMode("forgot")}>
              Forgot password?
            </button>
          </div>
          <Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </div>
        {authNotice && (
          <div className={authNotice.tone === "error" ? "form-error" : "auth-success"}>{authNotice.text}</div>
        )}
        {error && <div className="form-error">{error}</div>}
        {success && <div className="auth-success"><Check size={14} /><span>{success}</span></div>}
        <Button variant="primary" className="auth-submit" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </Button>
        <div className="auth-note">Access is managed by your CRM administrator.</div>
      </form>
    </main>
  );
}

function PasswordResetScreen({ mode }: { mode: Exclude<PasswordSetupMode, null> }) {
  const { session, completePasswordSetup, cancelPasswordSetup } = useCRM();
  const router = useRouter();
  const pathname = usePathname();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      await completePasswordSetup(password);
      if (pathname === "/reset-password") router.replace("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update your password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-screen">
      <form className="auth-card" onSubmit={submit}>
        <img src="/luminyde-logo.png" alt="Luminyde" width={152} height={34} className="auth-logo" />
        <div className="eyebrow">{mode === "invite" ? "TEAM INVITATION" : "PASSWORD RECOVERY"}</div>
        <h1>{mode === "invite" ? "Set your password" : "Choose a new password"}</h1>
        <p>
          {mode === "invite"
            ? "Create a password to finish activating your workspace account."
            : "Enter a new password for your Luminyde CRM account."}
        </p>
        {session?.user?.email && (
          <div className="auth-account-pill">Account: <b>{session.user.email}</b></div>
        )}
        <label className="form-field">
          <span>New password</span>
          <Input
            type="password"
            required
            minLength={8}
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
            placeholder="At least 8 characters"
          />
        </label>
        <label className="form-field">
          <span>Confirm password</span>
          <Input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
            placeholder="Re-enter password"
          />
        </label>
        {error && <div className="form-error">{error}</div>}
        <Button variant="primary" className="auth-submit" disabled={busy}>
          {busy ? "Saving password…" : mode === "invite" ? "Set password & continue" : "Update password"}
        </Button>
        <button
          type="button"
          className="auth-link-button"
          disabled={busy}
          onClick={() => void cancelPasswordSetup()}
        >
          Cancel and return to sign in
        </button>
      </form>
    </main>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { currentUser, tasks, authReady, remoteMode, session, passwordSetupMode, signOut, loadError, loadWarning, retryLoad, workspace } = useCRM();
  const [showLeadForm, setShowLeadForm] = useState(false);
  const [showAccountMenu, setShowAccountMenu] = useState(false);
  const [showWorkspaceMenu, setShowWorkspaceMenu] = useState(false);
  const [showWorkspaceSettings, setShowWorkspaceSettings] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [query, setQuery] = useState("");
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const workspaceMenuRef = useRef<HTMLDivElement | null>(null);
  const overdueCount = tasks.filter((task) => task.status === "Pending" && new Date(task.dueAt) < new Date()).length;
  const activeLabel = useMemo(() => navItems.find((item) => item.href === pathname)?.label ?? "Lead profile", [pathname]);
  const workspaceInitial = (workspace.name.trim()[0] || "L").toUpperCase();

  useEffect(() => {
    setMobileNavOpen(false);
    setShowWorkspaceMenu(false);
  }, [pathname]);

  useEffect(() => {
    if (workspace.name) document.title = workspace.name;
  }, [workspace.name]);

  const [logoLoadFailed, setLogoLoadFailed] = useState(false);

  useEffect(() => {
    setLogoLoadFailed(false);
  }, [workspace.logoUrl]);

  const brandLogoSrc = !logoLoadFailed && workspace.logoUrl ? workspace.logoUrl : "/luminyde-logo.png";

  useEffect(() => {
    if (!showWorkspaceMenu) return;
    function onOutside(event: MouseEvent) {
      if (workspaceMenuRef.current && !workspaceMenuRef.current.contains(event.target as Node)) {
        setShowWorkspaceMenu(false);
      }
    }
    function onEsc(event: KeyboardEvent) {
      if (event.key === "Escape") setShowWorkspaceMenu(false);
    }
    window.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onEsc);
    return () => {
      window.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onEsc);
    };
  }, [showWorkspaceMenu]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileNavOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileNavOpen]);

  useEffect(() => {
    if (!showAccountMenu) return;
    function handleOutsideClick(event: MouseEvent) {
      if (accountMenuRef.current && !accountMenuRef.current.contains(event.target as Node)) {
        setShowAccountMenu(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setShowAccountMenu(false);
    }
    window.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [showAccountMenu]);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    setShowAccountMenu(false);
    try {
      await signOut();
      router.replace("/");
    } finally {
      setLoggingOut(false);
    }
  }

  function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(`/leads?q=${encodeURIComponent(query)}`);
  }

  if (!authReady) return <div className="loading-screen"><span className="loader" />Loading your workspace</div>;
  if (remoteMode && passwordSetupMode && session) return <PasswordResetScreen mode={passwordSetupMode} />;
  if (remoteMode && !session) return <SignInScreen defaultResetMode={pathname === "/reset-password"} />;
  if (remoteMode && loadError) {
    return (
      <main className="auth-screen">
        <section className="auth-card" role="alert">
          <img
            src={brandLogoSrc}
            alt={workspace.name}
            className="auth-logo"
            onError={() => {
              if (brandLogoSrc !== "/luminyde-logo.png") setLogoLoadFailed(true);
            }}
          />
          <div className="eyebrow">WORKSPACE CONNECTION</div>
          <h1>CRM data could not load</h1>
          <p>Your account is signed in, but the CRM could not read the required workspace data from Supabase.</p>
          <div className="form-error load-error-detail">{loadError}</div>
          <div className="auth-secondary-actions">
            <Button variant="primary" onClick={() => void retryLoad()}>Retry loading CRM</Button>
            <Button disabled={loggingOut} onClick={() => void handleLogout()}>{loggingOut ? "Logging out…" : "Log out"}</Button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="app-frame">
      {mobileNavOpen && <div className="sidebar-backdrop" onClick={() => setMobileNavOpen(false)} aria-hidden="true" />}
      <aside className={`sidebar ${mobileNavOpen ? "open" : ""}`} aria-label="Workspace navigation">
        <div className="brand-row">
          <Link href="/" className="brand" onClick={() => setMobileNavOpen(false)}>
            <img
              src={brandLogoSrc}
              alt={workspace.name}
              className="brand-logo"
              onError={() => {
                if (brandLogoSrc !== "/luminyde-logo.png") setLogoLoadFailed(true);
              }}
            />
            <span className="brand-badge">CRM</span>
          </Link>
          <button type="button" className="icon-button mobile-nav-close" onClick={() => setMobileNavOpen(false)} aria-label="Close navigation"><X size={18} /></button>
        </div>
        <div className="workspace-menu-wrap" ref={workspaceMenuRef}>
          <button
            type="button"
            className={`workspace-switcher ${showWorkspaceMenu ? "open" : ""}`}
            aria-haspopup="dialog"
            aria-expanded={showWorkspaceMenu}
            onClick={() => setShowWorkspaceMenu((open) => !open)}
          >
            <div className="workspace-avatar">{workspaceInitial}</div>
            <span><b>{workspace.name}</b><small>{workspace.subtitle}</small></span>
            <ChevronDown size={15} />
          </button>
          {showWorkspaceMenu && (
            <div className="workspace-popover" role="menu" aria-label="Workspace menu">
              <div className="workspace-popover-head">
                <div className="workspace-avatar">{workspaceInitial}</div>
                <div>
                  <b>{workspace.name}</b>
                  <small>{workspace.subtitle}</small>
                </div>
              </div>
              <div className="workspace-popover-meta">
                <span>Timezone: <b>{workspace.timezone}</b></span>
                <span>Currency: <b>{workspace.currency}</b></span>
                <span>Default stage: <b>{workspace.defaultLeadStage}</b></span>
              </div>
              <button
                type="button"
                role="menuitem"
                className="workspace-popover-item"
                onClick={() => {
                  setShowWorkspaceMenu(false);
                  setMobileNavOpen(false);
                  setShowWorkspaceSettings(true);
                }}
              >
                <SlidersHorizontal size={14} />
                <span>{currentUser.role === "admin" ? "Edit workspace & logo" : "Workspace settings"}</span>
              </button>
              <Link
                href="/settings"
                role="menuitem"
                className="workspace-popover-item"
                onClick={() => {
                  setShowWorkspaceMenu(false);
                  setMobileNavOpen(false);
                }}
              >
                <Settings2 size={14} />
                <span>Team & integrations</span>
              </Link>
            </div>
          )}
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="main-nav">{navItems.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
          return <Link className={`nav-link ${active ? "active" : ""}`} href={href} key={href} onClick={() => setMobileNavOpen(false)}><Icon size={18} strokeWidth={active ? 2.2 : 1.8} /><span>{label}</span>{label === "Tasks" && overdueCount > 0 && <span className="nav-count">{overdueCount}</span>}</Link>;
        })}</nav>
        <div className="sidebar-spacer" />
        <div className="sidebar-tip"><div className="tip-icon"><Command size={16} /></div><b>Your next follow-up</b><p>Keep every conversation moving with a clear owner and next step.</p><Link href="/tasks" onClick={() => setMobileNavOpen(false)}>View tasks <span>↗</span></Link></div>
        <div className="sidebar-account">
          <div className="sidebar-user">
            <Avatar name={currentUser.name} color={currentUser.color} />
            <span className="profile-copy">
              <b>{currentUser.name}</b>
              <small>{currentUser.role === "admin" ? "Administrator" : "Team member"}</small>
            </span>
          </div>
          <button
            type="button"
            className="logout-button"
            disabled={loggingOut}
            onClick={() => void handleLogout()}
          >
            <LogOut size={14} />
            <span>{loggingOut ? "Logging out…" : remoteMode ? "Log out" : "Reset demo"}</span>
          </button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-context">
            <button type="button" className="icon-button mobile-nav-toggle" onClick={() => setMobileNavOpen(true)} aria-label="Open navigation" aria-expanded={mobileNavOpen}>
              <Menu size={19} />
            </button>
            <Link href="/" className="mobile-brand">
              <img
                src={brandLogoSrc}
                alt={workspace.name}
                className="mobile-brand-logo"
                onError={() => {
                  if (brandLogoSrc !== "/luminyde-logo.png") setLogoLoadFailed(true);
                }}
              />
            </Link>
            <span className="topbar-slash">/</span>
            <span className="topbar-active-label">{activeLabel}</span>
          </div>
          <div className="topbar-right">
            <form className="global-search" onSubmit={search}><Search size={16} /><Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search leads…" aria-label="Search leads" /><kbd>⌘ K</kbd></form>
            <Link className="topbar-icon" href="/tasks" aria-label="Tasks"><Bell size={18} />{overdueCount > 0 && <i />}</Link>
            <Button variant="primary" size="sm" icon={<Plus size={16} />} onClick={() => setShowLeadForm(true)}>New lead</Button>
            <div className="topbar-account" ref={accountMenuRef}>
              <button
                type="button"
                className="account-trigger"
                aria-haspopup="menu"
                aria-expanded={showAccountMenu}
                aria-label="Account menu"
                onClick={() => setShowAccountMenu((open) => !open)}
              >
                <Avatar name={currentUser.name} color={currentUser.color} size="sm" />
                <span className="account-trigger-name">{currentUser.name}</span>
                <ChevronDown size={14} />
              </button>
              {showAccountMenu && (
                <div className="account-dropdown" role="menu" aria-label="Account actions">
                  <div className="account-dropdown-head">
                    <b>{currentUser.name}</b>
                    <small>{currentUser.email || (currentUser.role === "admin" ? "Administrator" : "Team member")}</small>
                  </div>
                  <Link
                    href="/settings"
                    role="menuitem"
                    className="account-dropdown-item"
                    onClick={() => setShowAccountMenu(false)}
                  >
                    <Settings2 size={14} />
                    <span>Workspace settings</span>
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="account-dropdown-item danger"
                    disabled={loggingOut}
                    onClick={() => void handleLogout()}
                  >
                    <LogOut size={14} />
                    <span>{loggingOut ? "Logging out…" : remoteMode ? "Log out" : "Reset demo session"}</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="page-content">{loadWarning && <div className="bulk-feedback bulk-error load-warning" role="status"><span>Some workspace sections did not load: {loadWarning}</span><Button size="sm" onClick={() => void retryLoad()}>Retry</Button></div>}{children}</div>
        <footer className="page-footer"><span><Activity size={13} /> All activity is up to date</span><span><CircleHelp size={14} /> {workspace.name} · {workspace.timezone}</span></footer>
      </main>
      {showLeadForm && <LeadFormDialog onClose={() => setShowLeadForm(false)} />}
      {showWorkspaceSettings && <WorkspaceSettingsDialog onClose={() => setShowWorkspaceSettings(false)} />}
    </div>
  );
}
