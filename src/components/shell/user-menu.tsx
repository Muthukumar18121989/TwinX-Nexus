"use client";
import Link from "next/link";
import { useTheme } from "next-themes";
import { signOut } from "next-auth/react";
import { LogOut, Monitor, Moon, Shield, Sun } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ShellUser } from "./topbar";

export function UserMenu({ user }: { user: ShellUser }) {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className="ml-1 rounded-full" aria-label="Account menu">
          <Avatar name={user.name} email={user.email} image={user.image} size={28} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <div className="px-2 py-2">
          <div className="truncate text-[13px] font-medium">{user.name ?? user.email}</div>
          <div className="truncate text-[12px] text-fg-muted">{user.email}</div>
        </div>
        <DropdownMenuSeparator />
        {user.isAdmin && (
          <DropdownMenuItem asChild>
            <Link href="/admin/users">
              <Shield /> Admin
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        {[
          { v: "light", l: "Light", i: Sun },
          { v: "dark", l: "Dark", i: Moon },
          { v: "system", l: "System", i: Monitor },
        ].map(({ v, l, i: I }) => (
          <DropdownMenuItem key={v} onSelect={() => setTheme(v)} className={theme === v ? "bg-surface-hover" : undefined}>
            <I /> {l}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => signOut({ callbackUrl: "/login" })}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
