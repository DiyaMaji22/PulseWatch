import {
  AlertTriangle,
  Building2,
  Globe2,
  HeartPulse,
  LayoutDashboard,
  type LucideIcon
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

export const navPages: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/heartbeats', label: 'Heartbeats', icon: HeartPulse },
  { to: '/incidents', label: 'Incidents', icon: AlertTriangle },
  { to: '/status-pages', label: 'Status pages', icon: Globe2 },
  { to: '/workspace', label: 'Workspace', icon: Building2 }
];
