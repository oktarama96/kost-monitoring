"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";

import {
  LayoutDashboard,
  BedDouble,
  Gauge,
  ClipboardList,
  Building2,
  LogOut,
  Settings,
  Users,
} from "lucide-react";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/rooms", label: "Kamar", icon: BedDouble },
  { href: "/tenants", label: "Penghuni", icon: Users },
  { href: "/billing", label: "Meter", icon: Gauge },
  { href: "/billing-list", label: "Tagihan", icon: ClipboardList },
  { href: "/settings", label: "Pengaturan", icon: Settings },
];

export default function Navbar() {
  const pathname = usePathname();
  const { data: session } = useSession();
  return (
    <header className="mast">
      <div className="page-frame">
        <Link href="/" className="wordmark"><Building2 />KostManager</Link>
        <nav aria-label="Menu utama">
          {navItems.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>
              <Icon size={18} />{label}
            </Link>
          ))}
        </nav>
        <div className="account">
          <span>{session?.user?.name}</span>
          <button title="Keluar" aria-label="Keluar" onClick={() => signOut({ callbackUrl: "/login" })}>
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </header>
  );
}
