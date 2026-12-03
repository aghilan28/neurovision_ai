/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  LayoutDashboard,
  UsersRound,
  Layers,
  SquarePlus,
  UserRoundCog,
  ShieldCheck,
  Activity,
  X,
} from 'lucide-react';
import { NavigationId } from '../types/dashboard';

interface SidebarProps {
  activeNav: NavigationId;
  onSelectNav: (id: NavigationId) => void;
  userRoles?: string[];
  isOpenMobile?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  userRoles = [],
  isOpenMobile = false,
  onCloseMobile,
}) => {
  const isAdmin = userRoles.some((r) => r.toLowerCase() === 'admin');
  // Group A: Workspace (Exact 4 items matching prompt)
  const workspaceNavItems = [
    { id: 'dashboard' as NavigationId, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'patients' as NavigationId, label: 'Patients', icon: UsersRound },
    { id: 'studies' as NavigationId, label: 'Studies', icon: Layers },
    { id: 'new-study' as NavigationId, label: 'New Study', icon: SquarePlus },
  ];

  // Group B: Administration (Exact 3 items matching prompt)
  const adminNavItems = [
    { id: 'users-roles' as NavigationId, label: 'Users & Roles', icon: UsersRound },
    { id: 'audit-log' as NavigationId, label: 'Audit Log', icon: ShieldCheck },
    { id: 'system-health' as NavigationId, label: 'System Health', icon: Activity },
  ];

  const sidebarContent = (
    <div className="relative flex flex-col h-full w-[264px] min-w-[264px] bg-[#102746] text-[#FFFFFF] select-none overflow-hidden border-r border-white/[0.06]">
      {/* 1. Refined Brand Header (~112-120px) */}
      <div className="h-[114px] px-5 py-[22px] flex items-center justify-between shrink-0 border-b border-white/[0.07] bg-[#102746]">
        <div className="flex items-center gap-3.5 min-w-0">
          {/* 46x46 Rounded-Square Blue Logo */}
          <div className="w-[46px] h-[46px] rounded-[14px] bg-[#2469C9] flex items-center justify-center shrink-0 border border-white/10 shadow-xs">
            <svg
              className="w-[23px] h-[23px] text-white"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M2 12h3.5l2-6 3.5 12 3-9 2.5 5.5 2-2.5H22" />
            </svg>
          </div>

          {/* Brand Name + Subtitle (Wordmark is primary, single-line) */}
          <div className="flex flex-col min-w-0 justify-center">
            <div className="flex items-baseline leading-none">
              <span className="text-[25px] font-[800] tracking-tight text-white whitespace-nowrap">
                NeuroVision
              </span>
              <span className="text-[12px] font-semibold text-[#91A9C8] ml-0.5">
                ™
              </span>
            </div>
            <span className="text-[11.5px] font-[500] text-[#91A9C8] leading-tight mt-1 whitespace-nowrap">
              Clinical EEG Intelligence
            </span>
          </div>
        </div>

        {/* Mobile close drawer button */}
        {onCloseMobile && (
          <button
            onClick={onCloseMobile}
            className="md:hidden p-1.5 rounded-lg text-[#91A9C8] hover:text-white hover:bg-white/10 transition-colors ml-1"
            aria-label="Close menu"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* 2. Navigation Area: Natural vertical distribution, NO decorative images */}
      <div className="flex-1 min-h-0 px-3 py-6 overflow-y-auto no-scrollbar space-y-7">
        {/* Group A: WORKSPACE */}
        <div>
          <div className="px-3 text-[11px] font-[650] tracking-[1.1px] text-[#8299B8] uppercase mb-3">
            WORKSPACE
          </div>
          <div className="space-y-[4px]">
            {workspaceNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onSelectNav(item.id);
                    if (onCloseMobile) onCloseMobile();
                  }}
                  className={`relative w-full h-[48px] px-3.5 rounded-[12px] flex items-center justify-between text-[14.5px] font-[500] transition-colors duration-150 text-left group cursor-pointer ${
                    isActive
                      ? 'bg-[#2469D1] text-white font-[600] shadow-[0_2px_8px_rgba(36,105,209,0.35)]'
                      : 'text-[#B6C7DC] hover:text-[#FFFFFF] hover:bg-white/[0.055]'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0 pl-1">
                    <Icon
                      className={`w-[20px] h-[20px] shrink-0 transition-colors stroke-[2] ${
                        isActive
                          ? 'text-white'
                          : 'text-[#91A9C8] group-hover:text-white'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Divider between Workspace & Administration */}
        {isAdmin && (
          <>
            <div className="mx-2 border-t border-white/[0.07]" />

            {/* Group B: ADMINISTRATION */}
            <div>
              <div className="px-3 text-[11px] font-[650] tracking-[1.1px] text-[#8299B8] uppercase mb-3">
                ADMINISTRATION
              </div>
              <div className="space-y-[4px]">
                {adminNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        onSelectNav(item.id);
                        if (onCloseMobile) onCloseMobile();
                      }}
                      className={`relative w-full h-[48px] px-3.5 rounded-[12px] flex items-center justify-between text-[14.5px] font-[500] transition-colors duration-150 text-left group cursor-pointer ${
                        isActive
                          ? 'bg-[#0878F5] text-white font-[600] shadow-[0_2px_8px_rgba(8,120,245,0.35)]'
                          : 'text-[#B6C7DC] hover:text-[#FFFFFF] hover:bg-white/[0.055]'
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0 pl-1">
                        <Icon
                          className={`w-[20px] h-[20px] shrink-0 transition-colors stroke-[2] ${
                            isActive
                              ? 'text-white'
                              : 'text-[#91A9C8] group-hover:text-white'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Ambient bottom glowing wave matching reference */}
      <div className="absolute bottom-0 left-0 right-0 h-44 pointer-events-none overflow-hidden opacity-60">
        <svg
          viewBox="0 0 264 160"
          className="w-full h-full object-cover"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <path
            d="M -20 160 C 40 110, 110 145, 170 100 C 220 60, 250 85, 290 40 L 290 180 L -20 180 Z"
            fill="url(#blueWaveGrad)"
            opacity="0.5"
          />
          <path
            d="M -20 140 C 60 120, 120 160, 180 110 C 230 70, 260 90, 290 60"
            stroke="url(#blueWaveStroke)"
            strokeWidth="2.5"
          />
          <defs>
            <linearGradient id="blueWaveGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#0878F5" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#00E5FF" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id="blueWaveStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#0878F5" />
              <stop offset="50%" stopColor="#00E5FF" />
              <stop offset="100%" stopColor="#2979FF" />
            </linearGradient>
          </defs>
        </svg>
      </div>

      {/* 3. Purposeful Compact Bottom Footer */}
      <div className="h-[70px] px-5 py-3.5 flex flex-col justify-center shrink-0 border-t border-white/[0.07] bg-[#0D2340]/90 backdrop-blur-xs relative z-10">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-[9px] h-[9px] rounded-full bg-[#22C55E] shrink-0 shadow-xs" />
            <span className="text-[12.5px] font-[600] text-[#D5E1F0]">
              Workspace
            </span>
          </div>
          <span className="text-[11.5px] font-mono text-[#8197B5] tabular-nums">
            v2.4.1
          </span>
        </div>
        <div className="text-[11.5px] text-[#8197B5] truncate mt-0.5">
          NeuroVision Clinical Platform
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar (Fixed 264px, visible on md and up) */}
      <aside className="hidden md:block fixed top-0 left-0 bottom-0 w-[264px] h-screen z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Off-Canvas Drawer (below md) */}
      {isOpenMobile && (
        <div className="md:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 w-[264px] max-w-[85vw] h-full shadow-2xl animate-in slide-in-from-left duration-200">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
