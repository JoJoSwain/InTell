"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { StaffRole } from "@/lib/staff";
import { canManageStaff, canViewAudit, canViewSound } from "@/lib/staff";

type NavItem = { href: string; label: string; show: boolean };

function NavSection({
  title,
  items,
  pathname,
}: {
  title: string;
  items: NavItem[];
  pathname: string;
}) {
  const visible = items.filter((i) => i.show);
  if (!visible.length) return null;
  return (
    <div>
      <p className="px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </p>
      <ul className="mt-2 space-y-1">
        {visible.map((item) => {
          const active =
            pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                className={cn(
                  "block rounded-md px-2 py-2 text-sm",
                  active
                    ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent/70",
                )}
                aria-current={active ? "page" : undefined}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ShellSidebar({
  role,
  displayName,
}: {
  role: StaffRole;
  displayName: string;
}) {
  const pathname = usePathname();
  useEffect(() => {
    document.documentElement.dataset.jsReady = "1";
    return () => {
      delete document.documentElement.dataset.jsReady;
    };
  }, []);
  const story: NavItem[] = [
    { href: "/story/groves", label: "Groves", show: true },
    { href: "/story/characters", label: "Characters", show: true },
    { href: "/story/notes", label: "Story Notes", show: true },
    { href: "/story/releases", label: "Releases", show: true },
  ];
  const media: NavItem[] = [
    { href: "/media/audio", label: "Audio", show: true },
    { href: "/media/images", label: "Images", show: true },
  ];
  const sound: NavItem[] = [
    { href: "/sound/profiles", label: "Profiles", show: canViewSound(role) },
    { href: "/sound/zones", label: "Zones", show: canViewSound(role) },
    { href: "/sound/landcover", label: "Landcover", show: canViewSound(role) },
    { href: "/sound/music", label: "Music", show: canViewSound(role) },
    { href: "/sound/hush", label: "Hush", show: canViewSound(role) },
    {
      href: "/sound/groves/aaaaaaaa-bbbb-4ccc-8ddd-000000000010/cues",
      label: "Grove cues",
      show: canViewSound(role),
    },
    {
      href: "/simulate/aaaaaaaa-bbbb-4ccc-8ddd-000000000010",
      label: "Simulator",
      show: canViewSound(role),
    },
  ];
  const ops: NavItem[] = [
    { href: "/dashboard", label: "Dashboard", show: true },
    { href: "/regions", label: "Regions", show: true },
    { href: "/audit", label: "Audit", show: canViewAudit(role) },
    { href: "/staff", label: "Staff", show: canManageStaff(role) },
  ];

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-sidebar px-3 py-6">
      <div className="px-2">
        <p className="text-xs uppercase tracking-[0.18em] text-primary">
          Replaceplace
        </p>
        <p className="mt-1 font-serif text-lg font-semibold text-sidebar-foreground">
          InTell Admin
        </p>
        <p className="mt-2 truncate text-xs text-muted-foreground">
          {displayName} · {role}
        </p>
      </div>
      <nav className="mt-8 space-y-6" aria-label="Ops">
        <NavSection title="Story" items={story} pathname={pathname} />
        <NavSection title="Media" items={media} pathname={pathname} />
        <NavSection title="Sound" items={sound} pathname={pathname} />
        <NavSection title="Ops" items={ops} pathname={pathname} />
      </nav>
      <form action="/auth/sign-out" method="post" className="mt-auto px-2">
        <button
          type="submit"
          className="text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          Sign out
        </button>
      </form>
    </aside>
  );
}
