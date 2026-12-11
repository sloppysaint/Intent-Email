"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signIn, signOut, useSession } from "next-auth/react";
import { useEffect, type ReactNode } from "react";
import { BriefcaseBusiness, ChartColumn, Check, ChevronsUpDown, Inbox, LogOut, Plus, Trash2, TriangleAlert } from "lucide-react";
import toast from "react-hot-toast";
import { cn } from "@/lib/utils";
import { DataProvider, useData } from "./data";
import { ThemeToggle } from "./ThemeToggle";
import { Avatar, Button, Skeleton } from "./ui/primitives";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "./ui/dropdown-menu";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden>
        <rect width="24" height="24" rx="6" className="fill-brand" />
        <path d="M6 8.5 12 12.5l6-4" className="stroke-brand-foreground" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M6 13.5 9 16l4.5-4.5" className="stroke-brand-foreground" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" opacity=".55" />
      </svg>
      Intent
    </span>
  );
}

const NAV = [
  { href: "/jobs", label: "Job tracker", icon: BriefcaseBusiness },
  { href: "/insights", label: "Insights", icon: ChartColumn },
  { href: "", label: "Inbox", icon: Inbox },
];

function NavLinks({ base, compact }: { base: string; compact?: boolean }) {
  const path = usePathname();
  return (
    <nav className={cn(compact ? "flex gap-1" : "flex flex-col gap-0.5")}>
      {NAV.map(({ href, label, icon: Icon }) => {
        const to = base + href;
        const active = path === to;
        return (
          <Link
            key={label}
            href={to}
            className={cn(
              "flex items-center gap-2.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm transition-colors",
              active ? "bg-subtle font-medium text-foreground" : "text-muted-foreground hover:bg-subtle/70 hover:text-foreground"
            )}
          >
            <Icon className="size-4" />
            <span className={cn(compact && !active && "sr-only sm:not-sr-only")}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

function AccountMenu({ compact }: { compact?: boolean }) {
  const { source, accounts, account, setAccountId, reloadAccounts, accountsLoading } = useData();
  const demo = source.mode === "demo";

  const addAccount = async () => {
    await fetch("/api/accounts/link", { method: "POST" });
    signIn("google", { callbackUrl: window.location.href });
  };
  const disconnect = async (id: string, email: string) => {
    if (!confirm(`Disconnect ${email}? Its tracked applications will be deleted from Intent (nothing is deleted in Gmail).`)) return;
    try {
      await source.removeAccount(id);
      toast.success("Account disconnected");
      if (accounts.length <= 1) signOut({ callbackUrl: "/" });
      else reloadAccounts();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  if (accountsLoading) return <Skeleton className="h-10 w-full" />;
  if (!account) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full items-center gap-2.5 rounded-md p-1.5 text-left hover:bg-subtle data-[state=open]:bg-subtle">
        <Avatar name={account.name || account.email} src={account.image} size={28} />
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{account.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{account.email}</span>
            </span>
            <ChevronsUpDown className="size-3.5 text-faint" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side={compact ? "bottom" : "top"} className="w-64">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Gmail accounts</DropdownMenuLabel>
        {accounts.map((a) => (
          <DropdownMenuItem key={a._id} onSelect={() => setAccountId(a._id)} className="gap-2">
            <Avatar name={a.name || a.email} src={a.image} size={20} />
            <span className="min-w-0 flex-1 truncate">{a.email}</span>
            {a.needsReauth && <TriangleAlert className="size-3.5 text-amber-500" />}
            {a._id === account._id && <Check className="size-3.5" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        {demo ? (
          <DropdownMenuItem onSelect={() => signIn("google", { callbackUrl: "/dashboard/jobs" })}>
            <Plus className="size-4" /> Connect your Gmail
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem onSelect={addAccount}>
              <Plus className="size-4" /> Add another account
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => disconnect(account._id, account.email)} className="text-danger focus:text-danger">
              <Trash2 className="size-4" /> Disconnect {account.email.split("@")[0]}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => signOut({ callbackUrl: "/" })}>
              <LogOut className="size-4" /> Sign out
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ReauthBanner() {
  const { account, source } = useData();
  if (source.mode !== "live" || !account?.needsReauth) return null;
  return (
    <div className="flex items-center gap-3 border-b border-amber-300/50 bg-amber-50 px-4 py-2 text-sm text-amber-900 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-200">
      <TriangleAlert className="size-4 shrink-0" />
      <span className="flex-1">Google access for {account.email} expired. Reconnect to keep syncing.</span>
      <Button size="sm" variant="secondary" onClick={async () => {
        await fetch("/api/accounts/link", { method: "POST" });
        signIn("google", { callbackUrl: window.location.href });
      }}>Reconnect</Button>
    </div>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const { source } = useData();
  const demo = source.mode === "demo";

  return (
    <div className="flex h-dvh flex-col md:flex-row">
      {/* Sidebar (desktop) */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-surface/60 p-3 md:flex">
        <Link href="/" className="mb-6 px-2 pt-1"><Logo /></Link>
        <NavLinks base={source.base} />
        <div className="flex-1" />
        {demo && (
          <div className="mb-3 rounded-lg border border-border bg-surface p-3 text-[13px]">
            <p className="font-medium">You&apos;re in the demo</p>
            <p className="mt-1 text-muted-foreground">Sample inbox, real detection engine. Changes reset on reload.</p>
            <Button variant="primary" size="sm" className="mt-3 w-full" onClick={() => signIn("google", { callbackUrl: "/dashboard/jobs" })}>
              Connect your Gmail
            </Button>
          </div>
        )}
        <div className="flex items-center gap-1 border-t border-border pt-3">
          <div className="min-w-0 flex-1"><AccountMenu /></div>
          <ThemeToggle />
        </div>
      </aside>

      {/* Top bar (mobile) */}
      <header className="flex items-center gap-2 border-b border-border bg-surface px-3 py-2 md:hidden">
        <Link href="/"><Logo className="text-sm" /></Link>
        <div className="flex-1 overflow-x-auto"><NavLinks base={source.base} compact /></div>
        <ThemeToggle />
        <div className="w-10"><AccountMenu compact /></div>
      </header>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col">
        {demo && (
          <div className="border-b border-border bg-brand-soft px-4 py-1.5 text-center text-xs text-foreground md:hidden">
            Demo with sample data ·{" "}
            <button className="font-medium underline" onClick={() => signIn("google", { callbackUrl: "/dashboard/jobs" })}>
              Connect Gmail
            </button>
          </div>
        )}
        <ReauthBanner />
        {children}
      </main>
    </div>
  );
}

function RequireSession({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  useEffect(() => {
    if (status === "unauthenticated") router.replace("/");
  }, [status, router]);
  if (status !== "authenticated") {
    return <div className="flex h-dvh items-center justify-center"><Logo className="animate-pulse text-muted-foreground" /></div>;
  }
  return <>{children}</>;
}

export function AppShell({ mode, children }: { mode: "live" | "demo"; children: ReactNode }) {
  const inner = (
    <DataProvider mode={mode}>
      <Shell>{children}</Shell>
    </DataProvider>
  );
  return mode === "live" ? <RequireSession>{inner}</RequireSession> : inner;
}
