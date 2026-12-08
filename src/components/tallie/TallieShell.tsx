import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowUpRight, Compass, Home, Menu, Pin, Plane, Sparkles, X } from "lucide-react";
import { useAuth } from "@/auth/AuthProvider";
import { clearPendingAction } from "@/lib/pending-action";
import { authUrl } from "@/lib/return-path";

const primaryLinks = [
  { label: "Home", href: "/", icon: Home },
  { label: "Rajasthan demo", href: "/demo", icon: Compass },
];

function TripSplitMark({ expanded = true }: { expanded?: boolean }) {
  return (
    <Link to="/" className={`flex min-h-12 items-center rounded-lg px-1 ${expanded ? "gap-3" : "justify-center"}`} aria-label="TripSplit home">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-(--brand-primary)/45 bg-(--brand-primary)/12 text-(--brand-secondary)">
        <Plane aria-hidden="true" className="size-5 -rotate-12" />
      </span>
      {expanded && <span className="text-[17px] font-semibold tracking-[-0.04em] text-(--text-primary)">TripSplit</span>}
    </Link>
  );
}

function NavItems({ isAuthenticated, onNavigate, collapsed = false }: { isAuthenticated: boolean; onNavigate?: () => void; collapsed?: boolean }) {
  return (
    <nav aria-label="Main navigation" className="grid gap-1">
      {primaryLinks.map(({ label, href, icon: Icon }) => (
        <NavLink key={href} to={href} title={collapsed ? label : undefined} aria-label={collapsed ? label : undefined} onClick={onNavigate} end className={({ isActive }) => `motion-soft flex min-h-11 items-center ${collapsed ? "justify-center px-0" : "gap-3 px-3"} rounded-lg text-sm ${isActive ? "bg-(--surface-soft) font-medium text-(--text-primary)" : "text-(--text-secondary) hover:bg-(--surface-elevated) hover:text-(--text-primary)"}`}>
          <Icon aria-hidden="true" className="size-[18px]" />
          {!collapsed && <span>{label}</span>}
        </NavLink>
      ))}
      {isAuthenticated && (
        <NavLink to="/assistant" title={collapsed ? "Travel assistant" : undefined} aria-label={collapsed ? "Travel assistant" : undefined} onClick={onNavigate} className={({ isActive }) => `motion-soft flex min-h-11 items-center ${collapsed ? "justify-center px-0" : "gap-3 px-3"} rounded-lg text-sm ${isActive ? "bg-(--surface-soft) font-medium text-(--text-primary)" : "text-(--text-secondary) hover:bg-(--surface-elevated) hover:text-(--text-primary)"}`}>
          <Sparkles aria-hidden="true" className="size-[18px]" />{!collapsed && <span>Travel assistant</span>}
        </NavLink>
      )}
      {isAuthenticated && (
        <NavLink to="/dashboard" title={collapsed ? "My trips" : undefined} aria-label={collapsed ? "My trips" : undefined} onClick={onNavigate} className={({ isActive }) => `motion-soft flex min-h-11 items-center ${collapsed ? "justify-center px-0" : "gap-3 px-3"} rounded-lg text-sm ${isActive ? "bg-(--surface-soft) font-medium text-(--text-primary)" : "text-(--text-secondary) hover:bg-(--surface-elevated) hover:text-(--text-primary)"}`}>
          <Plane aria-hidden="true" className="size-[18px]" />{!collapsed && <span>My trips</span>}
        </NavLink>
      )}
    </nav>
  );
}

export function TallieShell({ children }: { children: ReactNode }) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [desktopExpanded, setDesktopExpanded] = useState(false);
  const [sidebarPinned, setSidebarPinned] = useState(false);
  const [sidebarFocusWithin, setSidebarFocusWithin] = useState(false);
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [signOutError, setSignOutError] = useState("");
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileDialogRef = useRef<HTMLDivElement>(null);
  const titleByPath: Record<string, string> = {
    "/": "Home",
    "/demo": "Demo trip",
    "/join": "Join with code",
    "/join/pending": "Invite handoff",
    "/login": "Sign in",
    "/signup": "Create account",
    "/forgot-password": "Password recovery",
    "/dashboard": "My trips",
    "/assistant": "Travel assistant",
    "/trips/new": "Create a trip",
  };
  const currentTitle = titleByPath[location.pathname] ?? (location.pathname.startsWith("/assistant/") ? "Travel assistant" : location.pathname.startsWith("/auth/") ? "Account" : location.pathname.endsWith("/expenses") ? "Expenses" : location.pathname.endsWith("/balances") ? "Balances" : location.pathname.endsWith("/analytics") ? "Trip analytics" : location.pathname.endsWith("/route") ? "Route itinerary" : "Trip workspace");

  async function handleSignOut() {
    clearPendingAction();
    try { await signOut(); navigate("/", { replace: true }); }
    catch (error) { setSignOutError(error instanceof Error ? error.message : "Sign out failed. Try again."); }
  }

  useEffect(() => {
    if (!mobileNavOpen) return;
    const dialog = mobileDialogRef.current;
    const firstFocusable = dialog?.querySelector<HTMLElement>("button, a[href]");
    firstFocusable?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileNavOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !dialog) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]")];
      const first = focusable[0]; const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [mobileNavOpen]);

  return (
    <div className="tallie-shell relative min-h-screen md:block">
      <aside aria-label="Main sidebar" onMouseEnter={() => setDesktopExpanded(true)} onMouseLeave={() => { if (!sidebarPinned && !sidebarFocusWithin) setDesktopExpanded(false); }} onFocusCapture={() => { setSidebarFocusWithin(true); setDesktopExpanded(true); }} onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) { setSidebarFocusWithin(false); if (!sidebarPinned && !event.currentTarget.matches(":hover")) setDesktopExpanded(false); } }} className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-(--border) bg-(--surface) py-5 shadow-[8px_0_28px_rgba(41,45,39,0.08)] transition-[width] duration-200 ease-out motion-reduce:transition-none md:flex ${desktopExpanded || sidebarPinned ? "w-[256px] px-4" : "w-[72px] px-2"}`}>
        <div className="flex items-center justify-between"><TripSplitMark expanded={Boolean(desktopExpanded || sidebarPinned)} />{(desktopExpanded || sidebarPinned) && <button type="button" aria-label={sidebarPinned ? "Unpin sidebar" : "Pin sidebar open"} aria-pressed={sidebarPinned} onClick={() => { setSidebarPinned((pinned) => !pinned); setDesktopExpanded(true); }} className="grid size-9 shrink-0 place-items-center rounded-lg text-(--text-muted) hover:bg-(--surface-soft) hover:text-(--text-primary)"><Pin aria-hidden="true" className={`size-4 ${sidebarPinned ? "fill-current" : ""}`} /></button>}</div>
        <div className={`mt-10 pb-2 text-[11px] font-semibold uppercase tracking-[0.13em] text-(--text-muted) ${desktopExpanded || sidebarPinned ? "px-3" : "text-center"}`}>{desktopExpanded || sidebarPinned ? "Workspace" : "···"}</div>
        <NavItems isAuthenticated={Boolean(user)} collapsed={!desktopExpanded && !sidebarPinned} />
        <div className={`mt-auto border-t border-(--border) pt-5 ${desktopExpanded || sidebarPinned ? "" : "flex justify-center"}`}>
          {(desktopExpanded || sidebarPinned) ? <><p className="px-3 text-xs leading-5 text-(--text-muted)">Plan together.<br />Settle fairly.</p>{!user && <Link to="/signup" className="mt-4 flex min-h-10 items-center justify-center gap-2 rounded-lg bg-(--brand-primary) px-3 text-sm font-medium text-white hover:bg-(--brand-primary-hover)">Get started <ArrowUpRight aria-hidden="true" className="size-4" /></Link>}</> : <Link to="/signup" aria-label={user ? "My trips" : "Get started"} className="grid size-10 place-items-center rounded-lg bg-(--brand-primary) text-white">{user ? <Plane className="size-4" /> : <ArrowUpRight className="size-4" />}</Link>}
        </div>
      </aside>

      <div className="ml-0 flex min-h-screen min-w-0 flex-col md:ml-[72px]">
        <header className="sticky top-0 z-20 flex h-[68px] shrink-0 items-center justify-between border-b border-(--border) bg-(--background) px-4 md:px-8">
          <div className="flex items-center gap-3">
            <button ref={menuButtonRef} type="button" className="grid size-10 place-items-center rounded-lg border border-(--border) text-(--text-secondary) md:hidden" aria-label={mobileNavOpen ? "Close navigation" : "Open navigation"} aria-expanded={mobileNavOpen} onClick={() => setMobileNavOpen((open) => !open)}>
              {mobileNavOpen ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
            <span className="text-sm text-(--text-muted)">TripSplit</span><span className="text-(--text-muted)">/</span><span className="text-sm font-medium text-(--text-primary)">{currentTitle}</span>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/join" className="hidden rounded-lg px-3 py-2 text-sm text-(--text-secondary) hover:bg-(--surface-elevated) hover:text-(--text-primary) sm:inline-flex">Join with code</Link>
            {user ? <button type="button" onClick={() => void handleSignOut()} className="rounded-lg border border-(--border) px-3 py-2 text-sm text-(--text-secondary) hover:border-(--brand-secondary)/55 hover:text-(--text-primary)">Sign out</button> : <Link to="/login" className="rounded-lg border border-(--border) px-3 py-2 text-sm text-(--text-secondary) hover:border-(--brand-secondary)/55 hover:text-(--text-primary)">Sign in</Link>}
          </div>
        </header>
        {signOutError && <p role="alert" className="border-b border-(--danger)/30 bg-(--danger)/8 px-4 py-2 text-sm text-(--danger) md:px-8">{signOutError}</p>}

        {mobileNavOpen && (
          <div ref={mobileDialogRef} tabIndex={-1} className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Mobile navigation">
            <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-(--text-primary)/35" onClick={() => setMobileNavOpen(false)} />
            <div className="relative flex h-full w-[min(84vw,320px)] flex-col border-r border-(--border) bg-(--surface) p-4 shadow-2xl">
              <div className="mb-8 flex items-center justify-between"><TripSplitMark /><button type="button" onClick={() => setMobileNavOpen(false)} className="grid size-10 place-items-center rounded-lg text-(--text-secondary)" aria-label="Close navigation"><X className="size-5" /></button></div>
              <NavItems isAuthenticated={Boolean(user)} onNavigate={() => setMobileNavOpen(false)} />
              <Link to={user ? "/trips/new" : authUrl("/trips/new")} onClick={() => setMobileNavOpen(false)} className="mt-6 flex min-h-11 items-center justify-center rounded-lg bg-(--brand-primary) text-sm font-medium text-white">Create a trip</Link>
              <Link to="/join" onClick={() => setMobileNavOpen(false)} className="mt-2 flex min-h-11 items-center justify-center rounded-lg border border-(--border) text-sm text-(--text-primary)">Join with code</Link>
            </div>
          </div>
        )}

        <main id="main-content" className="app-content mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-9">{children}</main>
        <footer className="border-t border-(--border) px-4 py-5 text-center text-xs text-(--text-muted) md:px-8">TripSplit · Shared routes and clear trip costs</footer>
      </div>
    </div>
  );
}
