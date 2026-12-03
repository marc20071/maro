
'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Code2,
  GraduationCap,
  History,
  Home,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Stethoscope,
  X,
  LogIn,
  UserPlus,
<<<<<<< HEAD
  Bell,
  Bot,
  Clapperboard,
  CirclePlay,
  Megaphone,
  MessageCircle,
  Music2,
  Search,
  UserRound,
  Film,
  Layers,
=======
>>>>>>> origin/main
} from 'lucide-react';

import Logo from './Logo';
import InstallButton from './InstallButton';
import { createClient } from '@/lib/supabase-browser';
<<<<<<< HEAD
import { ToastProvider, ViewerCtx } from './m/ui';
import { PlayerProvider, MiniPlayer } from './m/player';

type NavItem = { href: string; label: string; icon: React.ComponentType<{ size?: number; className?: string }>; guest?: boolean; group: 'maro' | 'ai' | 'account' };

// MARO platform sections + the existing AI sections (unchanged routes) + account pages.
const NAV: NavItem[] = [
  { href: '/home', label: 'Home', icon: Home, guest: true, group: 'maro' },
  { href: '/videos', label: 'Videos', icon: CirclePlay, guest: true, group: 'maro' },
  { href: '/shorts', label: 'Shorts', icon: Film, guest: true, group: 'maro' },
  { href: '/music', label: 'Music', icon: Music2, guest: true, group: 'maro' },
  { href: '/messages', label: 'Messages', icon: MessageCircle, group: 'maro' },
  { href: '/stories', label: 'Stories', icon: Layers, group: 'maro' },
  { href: '/search', label: 'Search', icon: Search, guest: true, group: 'maro' },
  { href: '/notifications', label: 'Notifications', icon: Bell, group: 'maro' },
  { href: '/profile', label: 'Profile', icon: UserRound, group: 'maro' },
  { href: '/studio', label: 'Creator Studio', icon: Clapperboard, group: 'maro' },
  { href: '/advertise', label: 'Advertise', icon: Megaphone, group: 'maro' },
  { href: '/', label: 'AI Assistant', icon: Bot, guest: true, group: 'ai' },
  { href: '/coding', label: 'Coding', icon: Code2, guest: true, group: 'ai' },
  { href: '/medicine', label: 'Medicine', icon: Stethoscope, guest: true, group: 'ai' },
  { href: '/learning', label: 'Learning', icon: GraduationCap, guest: true, group: 'ai' },
  { href: '/history', label: 'Chat history', icon: History, group: 'account' },
  { href: '/settings', label: 'Settings', icon: Settings, group: 'account' },
];
const MOBILE_TABS = [
  { href: '/home', label: 'Home', icon: Home },
  { href: '/videos', label: 'Videos', icon: CirclePlay },
  { href: '/shorts', label: 'Shorts', icon: Film },
  { href: '/music', label: 'Music', icon: Music2 },
  { href: '/messages', label: 'Messages', icon: MessageCircle },
];
// AI routes keep the original narrow, padded layout; social routes get wider layouts; Shorts/Messages are full-bleed.
const AI_PATHS = ['/', '/coding', '/medicine', '/learning', '/history', '/settings', '/admin'];
const FULL_BLEED = ['/shorts', '/messages'];
=======

const NAV = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/coding', label: 'Coding', icon: Code2 },
  { href: '/medicine', label: 'Medicine', icon: Stethoscope },
  { href: '/learning', label: 'Learning', icon: GraduationCap },
  { href: '/history', label: 'Chat history', icon: History },
  { href: '/settings', label: 'Settings', icon: Settings },
];
>>>>>>> origin/main

export default function Shell({
  children,
  name,
  email,
  isAdmin,
<<<<<<< HEAD
  userId = null,
=======
>>>>>>> origin/main
}: {
  children: React.ReactNode;
  name: string;
  email: string;
  isAdmin: boolean;
<<<<<<< HEAD
  userId?: string | null;
=======
>>>>>>> origin/main
}) {
  const path = usePathname();
  const router = useRouter();

  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);
<<<<<<< HEAD
  const [unread, setUnread] = useState(0);
=======
>>>>>>> origin/main

  useEffect(() => {
    setOpen(false);
  }, [path]);

  // Detect guest users
  const isGuest = !email || email === 'Not signed in';

  // Guests only access public AI sections
<<<<<<< HEAD
  const visibleNav = isGuest ? NAV.filter((item) => item.guest) : NAV;

  // Unread notifications badge (signed-in users only).
  useEffect(() => {
    if (isGuest) return;
    let stop = false;
    const tick = () =>
      fetch('/api/m/notifications?count=1')
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => { if (!stop && j) setUnread(j.unread ?? 0); })
        .catch(() => {});
    tick();
    const t = setInterval(tick, 60_000);
    return () => { stop = true; clearInterval(t); };
  }, [isGuest, path]);

  // Only authenticated administrators see Admin
  const items: NavItem[] = !isGuest && isAdmin
    ? [...visibleNav, { href: '/admin', label: 'Admin', icon: ShieldCheck, group: 'account' as const }]
=======
  const visibleNav = isGuest
    ? NAV.filter((item) =>
        ['/', '/coding', '/medicine', '/learning'].includes(item.href)
      )
    : NAV;

  // Only authenticated administrators see Admin
  const items = !isGuest && isAdmin
    ? [...visibleNav, { href: '/admin', label: 'Admin', icon: ShieldCheck }]
>>>>>>> origin/main
    : visibleNav;

  async function logout() {
    await createClient().auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  const nav = (
    <nav
      className="flex flex-1 flex-col gap-1 p-3"
      aria-label="Main"
    >
<<<<<<< HEAD
      {items.map(({ href, label, icon: Icon }, i) => {
        const active =
          href === '/' ? path === '/' : path.startsWith(href);
        const group = (items[i] as NavItem).group;
        const prev = i > 0 ? (items[i - 1] as NavItem).group : group;
        const heading = i === 0 || group !== prev;

        return (
          <div key={href}>
            {heading && !collapsed && group !== 'maro' && (
              <p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-mute">
                {group === 'ai' ? 'AI' : 'Account'}
              </p>
            )}
            <Link
              href={href}
              title={label}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm transition-colors ${
                active
                  ? 'bg-saffron-soft text-saffron'
                  : 'text-mute hover:bg-ink-700 hover:text-paper'
              }`}
            >
              <Icon size={18} className="shrink-0" />
              {!collapsed && <span>{label}</span>}
              {href === '/notifications' && unread > 0 && (
                <span className="ml-auto grid min-w-[20px] place-items-center rounded-full bg-saffron px-1.5 text-[11px] font-bold text-ink-950">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
          </div>
=======
      {items.map(({ href, label, icon: Icon }) => {
        const active =
          href === '/' ? path === '/' : path.startsWith(href);

        return (
          <Link
            key={href}
            href={href}
            title={label}
            aria-current={active ? 'page' : undefined}
            className={`flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm transition-colors ${
              active
                ? 'bg-saffron-soft text-saffron'
                : 'text-mute hover:bg-ink-700 hover:text-paper'
            }`}
          >
            <Icon size={18} className="shrink-0" />
            {!collapsed && <span>{label}</span>}
          </Link>
>>>>>>> origin/main
        );
      })}
    </nav>
  );

  // Guest and authenticated profile sections
  const profile = (
    <div className="border-t border-ink-700 p-3">

      {isGuest ? (
        // GUEST: Never display Logout or account information
        <div className="space-y-2">

          <Link
            href="/login"
            title="Log in"
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-saffron px-3 text-sm font-semibold text-ink-950 transition-opacity hover:opacity-90"
          >
            <LogIn size={18} />
            {!collapsed && <span>Log in</span>}
          </Link>


        </div>
      ) : (
        // LOGGED-IN USER: Display profile and Logout
        <>
          <div className="flex items-center gap-3 px-1 pb-2">

            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink-600 text-sm font-semibold">
              {name?.slice(0, 1).toUpperCase() || 'U'}
            </span>

            {!collapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm">{name}</p>
                <p className="truncate text-xs text-mute">{email}</p>
              </div>
            )}

          </div>

          <button
            onClick={logout}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-sm text-mute transition-colors hover:bg-ink-700 hover:text-paper"
          >
            <LogOut size={18} />
            {!collapsed && <span>Log out</span>}
          </button>
        </>
      )}

    </div>
  );

<<<<<<< HEAD
  const isAI = AI_PATHS.some((p) => (p === '/' ? path === '/' : path.startsWith(p)));
  const bleed = FULL_BLEED.some((p) => path.startsWith(p));

  return (
    <ToastProvider>
    <ViewerCtx.Provider value={{ id: isGuest ? null : userId, name }}>
    <PlayerProvider>
=======
  return (
>>>>>>> origin/main
    <div className="flex h-dvh overflow-hidden">

      {/* DESKTOP SIDEBAR */}
      <aside
        className={`hidden flex-col border-r border-ink-700 bg-ink-900 transition-[width] md:flex ${
          collapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center border-b border-ink-700 px-4">
          <Link href="/">
            <Logo withName={!collapsed} />
          </Link>
        </div>

        {nav}
        {profile}
      </aside>

      {/* MOBILE OVERLAY */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/60 md:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* MOBILE SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-ink-900 transition-transform md:hidden ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-hidden={!open}
      >
        <div className="flex h-16 items-center justify-between border-b border-ink-700 px-4">
          <Logo />

          <button
            aria-label="Close menu"
            onClick={() => setOpen(false)}
            className="p-2"
          >
            <X size={20} />
          </button>
        </div>

        {nav}
        {profile}
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex min-w-0 flex-1 flex-col">

        {/* HEADER */}
        <header className="flex h-16 shrink-0 items-center gap-2 border-b border-ink-700 bg-ink-900/80 px-3 pt-[env(safe-area-inset-top)] backdrop-blur sm:px-5">

          <button
            aria-label="Open menu"
            onClick={() => setOpen(true)}
            className="p-2 md:hidden"
          >
            <Menu size={22} />
          </button>

          <button
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed(!collapsed)}
            className="hidden p-2 text-mute hover:text-paper md:block"
          >
            {collapsed
              ? <PanelLeftOpen size={20} />
              : <PanelLeftClose size={20} />
            }
          </button>

          <span className="md:hidden">
            <Logo size={28} />
          </span>

          {/* RIGHT HEADER ACTIONS */}
          <div className="ml-auto flex items-center gap-2">

<<<<<<< HEAD
            <Link href="/search" aria-label="Search" className="grid h-10 w-10 place-items-center rounded-xl text-mute hover:bg-ink-700 hover:text-paper">
              <Search size={20} />
            </Link>
            {!isGuest && (
              <Link href="/notifications" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} className="relative grid h-10 w-10 place-items-center rounded-xl text-mute hover:bg-ink-700 hover:text-paper">
                <Bell size={20} />
                {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-saffron" />}
              </Link>
            )}
=======
>>>>>>> origin/main
            <InstallButton />

            {isGuest ? (
              <>
                <Link
                  href="/login"
                  className="rounded-xl px-3 py-2 text-sm text-paper transition-colors hover:bg-ink-700"
                >
                  Log in
                </Link>

                <Link
                  href="/login"
                  className="rounded-xl bg-saffron px-4 py-2 text-sm font-semibold text-ink-950 transition-opacity hover:opacity-90"
                >
                  Sign up
                </Link>
              </>
            ) : (
              <span className="hidden max-w-[180px] truncate text-sm text-mute sm:block">
                {name}
              </span>
            )}

          </div>
        </header>

        {/* PAGE CONTENT */}
<<<<<<< HEAD
        <main
          id="main"
          className={`flex min-h-0 flex-1 flex-col overflow-y-auto ${
            bleed ? 'pb-nav md:pb-0' : 'p-3 pb-nav sm:p-6 md:pb-6'
          }`}
        >
          <div
            className={`mx-auto flex w-full min-w-0 flex-1 flex-col ${
              bleed ? 'max-w-none' : isAI ? 'max-w-4xl' : 'max-w-6xl'
            }`}
          >
=======
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
          <div className="mx-auto flex w-full max-w-4xl min-w-0 flex-1 flex-col">
>>>>>>> origin/main
            {children}
          </div>
        </main>

<<<<<<< HEAD
        <MiniPlayer />

        {/* MOBILE BOTTOM NAVIGATION */}
        <nav
          aria-label="Primary"
          className="fixed inset-x-0 bottom-0 z-30 flex border-t border-ink-700 bg-ink-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        >
          {MOBILE_TABS.map(({ href, label, icon: Icon }) => {
            const active = path.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] ${
                  active ? 'text-saffron' : 'text-mute'
                }`}
              >
                <Icon size={22} />
                {label}
              </Link>
            );
          })}
          <button
            onClick={() => setOpen(true)}
            aria-label="More"
            className="flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] text-mute"
          >
            <Menu size={22} />
            More
          </button>
        </nav>

      </div>
    </div>
    </PlayerProvider>
    </ViewerCtx.Provider>
    </ToastProvider>
=======
      </div>
    </div>
>>>>>>> origin/main
  );
}
