import { Activity, Clapperboard, FileText, Plug, Radio, Settings, ShieldCheck } from "lucide-react";

export const NAV = [
  { to: "/floor", label: "Floor", icon: Radio, primary: true },
  { to: "/quotes", label: "Quotes", icon: FileText, primary: true },
  { to: "/approvals", label: "Approvals", icon: ShieldCheck, primary: true },
  { to: "/studio", label: "Studio", icon: Clapperboard, primary: false },
  { to: "/connections", label: "Connections", icon: Plug, primary: false },
  { to: "/activity", label: "Activity", icon: Activity, primary: false },
  { to: "/settings", label: "Settings", icon: Settings, primary: false },
] as const;
