/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  Bell,
  HelpCircle,
  ChevronDown,
  Menu,
  CheckCircle2,
  Settings,
  LogOut,
  User,
  Shield,
  X,
  FileCheck2,
  AlertTriangle,
} from 'lucide-react';

import { AuthenticatedClinician } from '../lib/auth';

interface TopNavProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onToggleMobileMenu: () => void;
  onOpenStudyById?: (studyId: string) => void;
  authUser: AuthenticatedClinician;
  onRequestSignOut: () => void;
  isSigningOut?: boolean;
}

export const TopNav: React.FC<TopNavProps> = ({
  searchQuery,
  onSearchChange,
  onToggleMobileMenu,
  onOpenStudyById,
  authUser,
  onRequestSignOut,
  isSigningOut = false,
}) => {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);

  const profileRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setIsNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const notifications = [
    {
      id: 'notif-1',
      title: 'Urgent Seizure Event Detected',
      time: '12m ago',
      studyId: 'NV-1247',
      desc: 'AI flagged 38s focal electrographic seizure on Left Temporal (T3-T5).',
      unread: true,
      priority: 'high',
    },
    {
      id: 'notif-2',
      title: 'Automated Montage Ready',
      time: '34m ago',
      studyId: 'NV-1246',
      desc: 'Artifact reduction & spike probability maps calculated for Arun Das.',
      unread: true,
      priority: 'normal',
    },
    {
      id: 'notif-3',
      title: 'Physician Review Assigned',
      time: '2h ago',
      studyId: 'NV-1248',
      desc: 'STAT consult requested from Neurological ICU Bed 4.',
      unread: false,
      priority: 'normal',
    },
  ];

  return (
    <header className="h-[76px] bg-white border-b border-[#D8E4F2] px-3.5 sm:px-6 lg:px-8 flex items-center justify-between gap-2 sticky top-0 z-50 select-none">
      {/* Left: Mobile Menu Toggle & Search Bar */}
      <div className="flex items-center gap-2 sm:gap-3.5 flex-1 min-w-0 max-w-[700px]">
        <button
          onClick={onToggleMobileMenu}
          className="md:hidden p-2 rounded-lg text-[#536A8A] hover:bg-[#F2F7FD] shrink-0"
          aria-label="Toggle navigation drawer"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* Global Search Pill Bar */}
        <div className="relative w-full min-w-0 max-w-[560px]">
          <div className="absolute inset-y-0 left-0 pl-3.5 sm:pl-4 flex items-center pointer-events-none">
            <Search className="w-4 h-4 text-[#7890AD]" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search patients, studies, or study ID..."
            className="w-full h-[42px] sm:h-[45px] pl-9 sm:pl-10 pr-8 sm:pr-9 bg-[#F2F7FD] border border-[#D8E4F2] rounded-full text-[13px] sm:text-[14px] text-[#10234B] placeholder-[#7890AD] focus:outline-none focus:border-[#2469C9] focus:bg-white focus:ring-2 focus:ring-[#2469C9]/10 transition-all duration-150"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-[#7890AD] hover:text-[#10234B]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Right: Controls & Clinician Profile */}
      <div className="flex items-center gap-1 sm:gap-3 md:gap-4 shrink-0">
        {/* Notification Bell */}
        <div className="relative" ref={notifRef}>
          <button
            onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
            className="relative p-2.5 rounded-full text-[#48658D] hover:text-[#10234B] hover:bg-[#F2F7FD] transition-colors"
            title="Clinical Notifications"
          >
            <Bell className="w-5 h-5" />
            {/* Blue notification dot */}
            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-[#2469C9] ring-2 ring-white" />
          </button>

          {/* Notifications Dropdown */}
          {isNotificationsOpen && (
            <div className="fixed left-3 right-3 top-[72px] sm:absolute sm:left-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96 max-w-[calc(100vw-24px)] bg-white rounded-xl shadow-xl border border-[#D8E4F2] p-3 z-50 animate-in fade-in zoom-in-95 duration-100">
              <div className="flex items-center justify-between pb-2 border-b border-[#EAF1F8] px-2">
                <span className="text-[14px] font-semibold text-[#10234B]">Clinical Alerts</span>
                <span className="text-[11px] font-medium text-[#2469C9] bg-[#EAF1F8] px-2 py-0.5 rounded-full">
                  2 New
                </span>
              </div>
              <div className="divide-y divide-[#F2F7FD] max-h-72 overflow-y-auto mt-1">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (onOpenStudyById) onOpenStudyById(n.studyId);
                      setIsNotificationsOpen(false);
                    }}
                    className={`p-2.5 hover:bg-[#F7FAFD] rounded-lg cursor-pointer transition-colors ${
                      n.unread ? 'bg-[#F2F7FD]/60' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        {n.priority === 'high' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-[#EA8A19]" />
                        ) : (
                          <FileCheck2 className="w-3.5 h-3.5 text-[#2469C9]" />
                        )}
                        <span className="text-[13px] font-medium text-[#10234B]">{n.title}</span>
                      </div>
                      <span className="text-[11px] text-[#7890AD]">{n.time}</span>
                    </div>
                    <p className="text-[12px] text-[#536A8A] mt-1 leading-snug">{n.desc}</p>
                    <div className="mt-1 text-[11px] font-semibold text-[#2469C9] flex items-center gap-1">
                      <span>Study: {n.studyId}</span>
                      <span>·</span>
                      <span className="hover:underline">Review &rarr;</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Help Icon */}
        <button
          onClick={() => setIsHelpOpen(true)}
          className="p-2.5 rounded-full text-[#48658D] hover:text-[#10234B] hover:bg-[#F2F7FD] transition-colors"
          title="Clinical Documentation & Shortcuts"
        >
          <HelpCircle className="w-5 h-5" />
        </button>

        {/* Vertical Divider */}
        <div className="hidden sm:block w-[1px] h-8 bg-[#D8E4F2] mx-1" />

        {/* Doctor Profile Pill / Dropdown Trigger */}
        <div className="relative" ref={profileRef}>
          <button
            onClick={() => setIsProfileOpen(!isProfileOpen)}
            className="flex items-center gap-3 p-1 pl-1.5 pr-2 rounded-full hover:bg-[#F2F7FD] transition-colors group cursor-pointer"
          >
            {/* Doctor Portrait */}
            <div className="w-[44px] h-[44px] rounded-full overflow-hidden border border-[#D8E4F2] bg-slate-100 shrink-0">
              <img
                src={authUser.avatarUrl || '/assets/doctor_avatar_clean.png'}
                alt={authUser.name}
                className="w-full h-full object-cover"
              />
            </div>

            {/* Doctor Name & Role */}
            <div className="hidden sm:flex flex-col text-left leading-tight">
              <span className="text-[14px] font-bold text-[#10234B] tracking-tight">
                {authUser.name}
              </span>
              <span className="text-[12px] font-medium text-[#536A8A]">
                {authUser.role}
              </span>
            </div>

            <ChevronDown className={`w-4 h-4 text-[#536A8A] transition-transform duration-150 ${isProfileOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* Profile Dropdown */}
          {isProfileOpen && (
            <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-24px)] bg-white rounded-xl shadow-xl border border-[#D8E4F2] p-3 z-50 animate-in fade-in zoom-in-95 duration-100">
              <div className="flex items-center gap-3 p-2 border-b border-[#EAF1F8] pb-3">
                <div className="w-12 h-12 rounded-full overflow-hidden border border-[#D8E4F2] shrink-0">
                  <img
                    src={authUser.avatarUrl || '/assets/doctor_avatar_clean.png'}
                    alt={authUser.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div>
                  <h4 className="text-[14px] font-bold text-[#10234B]">{authUser.name}</h4>
                  <p className="text-[12px] text-[#536A8A]">{authUser.fullTitle}</p>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#16A34A] font-medium mt-0.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A]" />
                    On Duty · STAT EEG Ready
                  </span>
                </div>
              </div>

              <div className="py-2 text-[12px] text-[#536A8A] border-b border-[#EAF1F8]">
                <div className="px-2 py-1 flex justify-between">
                  <span>Affiliation:</span>
                  <span className="font-semibold text-[#10234B]">{authUser.affiliation}</span>
                </div>
                <div className="px-2 py-1 flex justify-between">
                  <span>Montage Standard:</span>
                  <span className="font-semibold text-[#10234B]">{authUser.montageStandard}</span>
                </div>
              </div>

              <div className="pt-2 space-y-1">
                <button
                  type="button"
                  onClick={() => setIsProfileOpen(false)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-[13px] text-[#10234B] hover:bg-[#F2F7FD] flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <User className="w-4 h-4 text-[#536A8A]" />
                  <span>Clinician Profile &amp; Credentials</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsProfileOpen(false)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-[13px] text-[#10234B] hover:bg-[#F2F7FD] flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <Settings className="w-4 h-4 text-[#536A8A]" />
                  <span>EEG Display Preferences</span>
                </button>
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={() => {
                    if (isSigningOut) return;
                    setIsProfileOpen(false);
                    onRequestSignOut();
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg text-[13px] text-[#EA8A19] hover:bg-[#FFF8F0] disabled:opacity-60 disabled:cursor-not-allowed flex items-center gap-2.5 text-left cursor-pointer"
                >
                  <LogOut className="w-4 h-4 text-[#EA8A19]" />
                  <span>{isSigningOut ? 'Signing out...' : 'Sign Out Session'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Help Modal */}
      {isHelpOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#D8E4F2] animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-[#D8E4F2]">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-[#2469C9]" />
                <h3 className="text-[17px] font-bold text-[#10234B]">NeuroVision EEG Copilot Help</h3>
              </div>
              <button
                onClick={() => setIsHelpOpen(false)}
                className="p-1 rounded-lg text-[#7890AD] hover:bg-[#F2F7FD]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="py-4 space-y-3 text-[13px] text-[#536A8A]">
              <p>
                <strong>NeuroVision™</strong> provides AI-assisted waveform analysis, automatic spike/wave
                detection, and clinical throughput management for diagnostic EEG recordings.
              </p>
              <div className="bg-[#F2F7FD] p-3 rounded-xl border border-[#D8E4F2] space-y-1.5">
                <div className="font-semibold text-[#10234B] text-[12px] uppercase tracking-wider">
                  Supported EEG Standards
                </div>
                <div>• Formats: EDF, EDF+, BDF, ASCII, and Nihon Kohden export</div>
                <div>• Channels: 10-20 standard (19-channel routine to 128-channel high-density)</div>
                <div>• Montages: Double Banana, Longitudinal Bipolar, Average Ref, Laplacian</div>
              </div>
              <div className="text-[12px] text-[#7890AD] pt-1">
                Clinical safety notice: All AI findings are diagnostic aids and require qualified neurologist verification prior to final clinical sign-off.
              </div>
            </div>
            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setIsHelpOpen(false)}
                className="px-4 py-2 bg-[#2469C9] text-white text-[13px] font-medium rounded-xl hover:bg-[#1E58A8] transition-colors"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
