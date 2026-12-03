/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Activity,
  UsersRound,
  UserRound,
  TriangleAlert,
  LockKeyhole,
  Layers,
  Settings,
  Search,
  SlidersHorizontal,
  Clock3,
  Calendar,
  ChevronDown,
  X,
  Copy,
  Check,
  Monitor,
  Laptop,
  Info,
  LogIn,
  Upload,
  FileCheck2,
  Eye,
} from 'lucide-react';
import {
  AuditEvent,
  AuditCategory,
  AuditStatus,
  AUDIT_CATEGORIES,
  AUDIT_METRICS,
  INITIAL_AUDIT_EVENTS,
} from '../data/mockAuditData';

interface AuditLogPageProps {
  onNavigate?: (navId: any) => void;
  showToast?: (message: string) => void;
}

export const AuditLogPage: React.FC<AuditLogPageProps> = ({
  onNavigate,
  showToast: parentShowToast,
}) => {
  // Active category filter (default: 'all')
  const [selectedCategory, setSelectedCategory] = useState<AuditCategory>('all');

  // Selected event for the Event Details panel (default: Event 1 EVT-20250128-11422)
  const [selectedEventId, setSelectedEventId] = useState<string>('EVT-20250128-11422');

  // Whether Event Details panel is open
  const [isDetailsOpen, setIsDetailsOpen] = useState<boolean>(true);

  // Search input query
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isSearchVisible, setIsSearchVisible] = useState<boolean>(false);

  // Date range filter
  const [dateRange, setDateRange] = useState<'Last 7 Days' | 'Today' | 'Last 30 Days'>('Last 7 Days');
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState<boolean>(false);

  // Filter popup state
  const [isFilterModalOpen, setIsFilterModalOpen] = useState<boolean>(false);
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Copied event ID indicator
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState<boolean>(false);

  // Fallback showToast handler
  const showToast = (msg: string) => {
    if (parentShowToast) {
      parentShowToast(msg);
    }
  };

  // Filtered events
  const filteredEvents = useMemo(() => {
    return INITIAL_AUDIT_EVENTS.filter((evt) => {
      // Category match
      if (selectedCategory !== 'all' && evt.category !== selectedCategory) {
        return false;
      }
      // Role filter match
      if (roleFilter !== 'all' && evt.role !== roleFilter) {
        return false;
      }
      // Status filter match
      if (statusFilter !== 'all' && evt.status !== statusFilter) {
        return false;
      }
      // Search query match
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesDesc = evt.description.toLowerCase().includes(q);
        const matchesUser = evt.user.toLowerCase().includes(q);
        const matchesId = evt.id.toLowerCase().includes(q);
        const matchesIp = evt.ipAddress.toLowerCase().includes(q);
        if (!matchesDesc && !matchesUser && !matchesId && !matchesIp) {
          return false;
        }
      }
      return true;
    });
  }, [selectedCategory, roleFilter, statusFilter, searchQuery]);

  // Selected event object
  const selectedEvent = useMemo(() => {
    return INITIAL_AUDIT_EVENTS.find((e) => e.id === selectedEventId) || INITIAL_AUDIT_EVENTS[0];
  }, [selectedEventId]);

  // Handle copy event ID
  const handleCopyId = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    navigator.clipboard?.writeText(id);
    setCopiedId(id);
    showToast(`Event ID ${id} copied to clipboard.`);
    setTimeout(() => {
      setCopiedId(null);
    }, 2500);
  };

  // Helper to render Event Row icon
  const renderEventIcon = (type: string, status: AuditStatus) => {
    switch (type) {
      case 'login':
        return (
          <div className="w-8 h-8 rounded-full bg-[#D8F7E8] text-[#078A4B] flex items-center justify-center shrink-0 shadow-2xs">
            <LogIn className="w-4 h-4 stroke-[2.4]" />
          </div>
        );
      case 'patient':
        return (
          <div className="w-8 h-8 rounded-full bg-[#E5F1FF] text-[#2878F0] flex items-center justify-center shrink-0 shadow-2xs">
            <Eye className="w-4 h-4 stroke-[2.4]" />
          </div>
        );
      case 'upload':
        return (
          <div className="w-8 h-8 rounded-full bg-[#E5F1FF] text-[#2878F0] flex items-center justify-center shrink-0 shadow-2xs">
            <Upload className="w-4 h-4 stroke-[2.4]" />
          </div>
        );
      case 'report':
        return (
          <div className="w-8 h-8 rounded-full bg-[#E5F1FF] text-[#2878F0] flex items-center justify-center shrink-0 shadow-2xs">
            <FileCheck2 className="w-4 h-4 stroke-[2.4]" />
          </div>
        );
      case 'failed':
        return (
          <div className="w-8 h-8 rounded-full bg-[#FFE1E1] text-[#D92D20] flex items-center justify-center shrink-0 shadow-2xs">
            <ShieldAlert className="w-4 h-4 stroke-[2.4]" />
          </div>
        );
      case 'settings':
        return (
          <div className="w-8 h-8 rounded-full bg-[#EAF3FF] text-[#2878F0] flex items-center justify-center shrink-0 shadow-2xs">
            <Settings className="w-4 h-4 stroke-[2.4]" />
          </div>
        );
      case 'security':
        return (
          <div className="w-8 h-8 rounded-full bg-[#FFF0D9] text-[#F59A16] flex items-center justify-center shrink-0 shadow-2xs">
            <ShieldAlert className="w-4 h-4 stroke-[2.4]" />
          </div>
        );
      default:
        return (
          <div className="w-8 h-8 rounded-full bg-[#EAF3FF] text-[#2878F0] flex items-center justify-center shrink-0 shadow-2xs">
            <Activity className="w-4 h-4 stroke-[2.4]" />
          </div>
        );
    }
  };

  // Helper to render Category Icon
  const renderCategoryIcon = (iconName: string, isSelected: boolean) => {
    const className = `w-4 h-4 ${isSelected ? 'text-white' : ''}`;
    switch (iconName) {
      case 'grid':
        return <Layers className={className} />;
      case 'lock':
        return <LockKeyhole className={className} />;
      case 'user':
        return <UserRound className={className} />;
      case 'layers':
        return <Layers className={className} />;
      case 'settings':
        return <Settings className={className} />;
      case 'shield':
        return <ShieldAlert className={className} />;
      default:
        return <Activity className={className} />;
    }
  };

  // Helper to render Summary Metric Trend Line (§1 & §3)
  // Positioned in Row 2 underneath metric content. Full-width, clean, and elegant.
  const renderSparkline = (color: string, id: string) => {
    let pathD = 'M 0 24 C 40 24, 70 14, 110 18 C 145 22, 175 10, 200 8';
    let areaD = 'M 0 24 C 40 24, 70 14, 110 18 C 145 22, 175 10, 200 8 L 200 32 L 0 32 Z';

    if (id === 'active-users') {
      pathD = 'M 0 26 C 45 26, 85 18, 125 14 C 155 10, 180 8, 200 6';
      areaD = 'M 0 26 C 45 26, 85 18, 125 14 C 155 10, 180 8, 200 6 L 200 32 L 0 32 Z';
    } else if (id === 'flagged-events') {
      pathD = 'M 0 22 C 40 22, 75 16, 110 18 C 145 20, 175 12, 200 10';
      areaD = 'M 0 22 C 40 22, 75 16, 110 18 C 145 20, 175 12, 200 10 L 200 32 L 0 32 Z';
    } else if (id === 'logging-availability') {
      pathD = 'M 0 22 C 40 22, 70 12, 105 18 C 140 24, 175 10, 200 8';
      areaD = 'M 0 22 C 40 22, 70 12, 105 18 C 140 24, 175 10, 200 8 L 200 32 L 0 32 Z';
    }

    return (
      <svg
        viewBox="0 0 200 32"
        preserveAspectRatio="none"
        className="w-full h-full block overflow-hidden"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d={pathD}
          stroke={color}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d={areaD}
          fill={color}
          fillOpacity="0.08"
        />
      </svg>
    );
  };

  return (
    <div className="w-full flex flex-col min-w-0 bg-[#EAF2FC] min-h-[calc(100vh-76px)] select-none">
      {/* ────────────────────────────────────────────────────────────
          1. AUDIT LOG HERO BANNER
          Pixel-Perfect Reproduction with Luminous Blue Wave & Features
          ──────────────────────────────────────────────────────────── */}
      <section
        className="w-full relative overflow-hidden text-white pt-8 pb-10 px-4 sm:px-6 lg:px-8"
        style={{
          background: 'linear-gradient(112deg, #073574 0%, #0755A9 48%, #082D78 100%)',
        }}
      >
        {/* Luminous blue/cyan wave running through the right side of the banner */}
        <div className="absolute right-0 top-0 bottom-0 w-[55%] pointer-events-none overflow-hidden opacity-85">
          <svg
            viewBox="0 0 600 194"
            preserveAspectRatio="none"
            className="w-full h-full object-cover"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M0,130 C120,40 260,170 380,85 C460,25 540,65 600,45 L600,194 L0,194 Z"
              fill="url(#waveGradAudit)"
              fillOpacity="0.32"
            />
            <path
              d="M0,140 C140,55 240,165 370,90 C450,35 530,68 600,50"
              stroke="url(#strokeGradAudit)"
              strokeWidth="2.8"
              fill="none"
              opacity="0.95"
            />
            <path
              d="M0,165 C160,85 280,185 410,115 C490,65 550,92 600,75"
              stroke="#38BDF8"
              strokeWidth="1.4"
              fill="none"
              opacity="0.5"
            />
            <defs>
              <linearGradient id="waveGradAudit" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#2878F0" stopOpacity="0" />
                <stop offset="45%" stopColor="#00A3FF" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.1" />
              </linearGradient>
              <linearGradient id="strokeGradAudit" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#2878F0" stopOpacity="0.2" />
                <stop offset="50%" stopColor="#38BDF8" stopOpacity="1" />
                <stop offset="100%" stopColor="#67E8F9" stopOpacity="0.9" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* Banner Content Container */}
        <div className="max-w-[1560px] mx-auto w-full relative z-10 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-6">
          {/* Left Column: Heading, Breadcrumb & Subtitle */}
          <div className="flex flex-col max-w-[680px]">
            {/* Breadcrumb label */}
            <span className="text-[12px] font-[750] tracking-[0.14em] uppercase text-[#60A5FA] mb-2 select-none">
              ADMINISTRATION
            </span>

            {/* Main Page Title with Left Cyan Accent Bar */}
            <div className="flex items-center gap-3.5 mb-2.5">
              <div className="w-[4px] h-[34px] sm:h-[38px] bg-[#38BDF8] rounded-full shadow-[0_0_12px_#38BDF8]" />
              <h1 className="text-[34px] sm:text-[42px] font-[850] text-white tracking-tight leading-none m-0">
                Audit Log
              </h1>
            </div>

            {/* Subtitle */}
            <p className="text-[14.5px] sm:text-[15.5px] text-[#D0E2FF] font-[450] leading-snug m-0">
              Secure, chronological record of user activity and system events.
            </p>
          </div>

          {/* Right Column: Three Feature Indicators */}
          <div className="shrink-0 flex items-center self-start xl:self-auto max-w-full">
            <div className="flex flex-wrap sm:inline-flex items-center gap-4 sm:gap-5 px-4 sm:px-6 py-3 rounded-[20px] bg-[#0E4994]/65 backdrop-blur-md border border-[#2170D4]/40 shadow-[0_8px_24px_rgba(3,27,62,0.35)]">
              {/* Feature 1: Access Tracking */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#1054A6] border border-[#168BFA]/40 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <LockKeyhole className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <div className="flex flex-col justify-center leading-tight">
                  <span className="text-[13px] sm:text-[13.5px] font-[650] text-white">Access</span>
                  <span className="text-[13px] sm:text-[13.5px] font-[650] text-white">Tracking</span>
                </div>
              </div>

              {/* Divider 1 */}
              <div className="hidden sm:block w-[1px] h-8 bg-white/20 shrink-0" />

              {/* Feature 2: Activity Monitoring */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#1054A6] border border-[#168BFA]/40 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Layers className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <div className="flex flex-col justify-center leading-tight">
                  <span className="text-[13px] sm:text-[13.5px] font-[650] text-white">Activity</span>
                  <span className="text-[13px] sm:text-[13.5px] font-[650] text-white">Monitoring</span>
                </div>
              </div>

              {/* Divider 2 */}
              <div className="hidden sm:block w-[1px] h-8 bg-white/20 shrink-0" />

              {/* Feature 3: Audit Trails */}
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-[40px] h-[40px] sm:w-[42px] sm:h-[42px] rounded-full bg-[#1054A6] border border-[#168BFA]/40 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Activity className="w-4.5 h-4.5 sm:w-5 sm:h-5 stroke-[2.2]" />
                </div>
                <div className="flex flex-col justify-center leading-tight">
                  <span className="text-[13px] sm:text-[13.5px] font-[650] text-white">Audit</span>
                  <span className="text-[13px] sm:text-[13.5px] font-[650] text-white">Trails</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ────────────────────────────────────────────────────────────
          2. MAIN WORKSPACE CONTENT AREA
          ──────────────────────────────────────────────────────────── */}
      <div className="w-full px-4 sm:px-6 lg:px-8 pt-5 pb-8 flex-1 flex flex-col">
        <div className="max-w-[1560px] mx-auto w-full flex-1 flex flex-col space-y-4">
        {/* ══════════════════════════════════════════════════════════
            SECTION 1: FOUR AUDIT SUMMARY KPI CARDS
            Two-Column, Two-Row Layout:
            Row 1: [Icon (64px)] [Value + Label (1fr)]
            Row 2: [Icon (spanned)] [Sparkline (100% width, under text)]
            Graph NEVER sits beside or overlaps text.
            ══════════════════════════════════════════════════════════ */}
        <div className="audit-kpi-grid">
          {AUDIT_METRICS.map((metric) => (
            <div key={metric.id} className="audit-kpi-card">
              {/* Region 1: Fixed 64px Icon (Spans Row 1 & 2) */}
              <div
                className="audit-kpi-icon shadow-2xs"
                style={{ backgroundColor: metric.iconBg, color: metric.iconColor }}
              >
                {metric.id === 'total-events' && <Activity className="w-6 h-6 stroke-[2.4]" />}
                {metric.id === 'active-users' && <UsersRound className="w-6 h-6 stroke-[2.4]" />}
                {metric.id === 'flagged-events' && <TriangleAlert className="w-6 h-6 stroke-[2.4]" />}
                {metric.id === 'logging-availability' && <ShieldCheck className="w-6 h-6 stroke-[2.4]" />}
              </div>

              {/* Region 2: Upper-Right Content (Value + Label) */}
              <div className="audit-kpi-content">
                <span className="audit-kpi-value">
                  {metric.value}
                </span>
                <span className="audit-kpi-label">
                  {metric.label}
                </span>
              </div>

              {/* Region 3: Lower-Right Sparkline (Directly Underneath Content) */}
              <div className="audit-kpi-chart">
                {renderSparkline(metric.trendColor, metric.id)}
              </div>
            </div>
          ))}
        </div>

        {/* ══════════════════════════════════════════════════════════
            SECTION 2: THREE-COLUMN WORKSPACE
            Responsive CSS Grid: repeat(3, minmax(0, 1fr))
            All 3 panels have precisely equal widths and matching outer heights (700px on desktop)
            ══════════════════════════════════════════════════════════ */}
        <div className="audit-main-grid flex-1">
          {/* ──────────────────────────────────────────────────────────
              PANEL 1: EVENT CATEGORIES & GOVERNANCE POLICY (Left Column)
              Balanced from top to bottom with zero empty spaces
              ────────────────────────────────────────────────────────── */}
          <div className="audit-panel audit-column min-w-0">
            {/* Header Row */}
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EAF1F8] mb-3 min-w-0">
              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                <SlidersHorizontal className="w-4 h-4 text-[#2878F0] stroke-[2.4] shrink-0" />
                <h3 className="text-[15px] 2xl:text-[16px] font-[700] text-[#142B57] tracking-tight m-0 leading-tight whitespace-nowrap">
                  Event Categories
                </h3>
              </div>
              <span className="text-[10.5px] font-[700] text-[#6683AA] bg-[#F1F6FD] px-2 py-0.5 rounded-full whitespace-nowrap shrink-0">
                6 Active
              </span>
            </div>

            {/* Category Rows: Strict 3-Column Grid per Row */}
            <div className="space-y-1 mb-3">
              {AUDIT_CATEGORIES.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat.id);
                      showToast(`Filtered by category: ${cat.label}`);
                    }}
                    className={`audit-category-item cursor-pointer ${
                      isSelected
                        ? 'bg-[#2878F0] text-white shadow-[0_3px_10px_rgba(40,120,240,0.3)]'
                        : 'text-[#142B57] hover:bg-[#F2F7FF]'
                    }`}
                  >
                    {/* Col 1: Icon Container */}
                    <div
                      className={`w-6.5 h-6.5 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected ? 'bg-white/20 text-white' : ''
                      }`}
                      style={
                        isSelected
                          ? {}
                          : { backgroundColor: cat.iconBg, color: cat.accentColor }
                      }
                    >
                      {renderCategoryIcon(cat.iconName, isSelected)}
                    </div>

                    {/* Col 2: Category Name */}
                    <span className="audit-category-label">
                      {cat.label}
                    </span>

                    {/* Col 3: Count Badge */}
                    <span
                      className={`audit-category-count tabular-nums ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-[#EAF3FF] text-[#6683AA]'
                      }`}
                    >
                      {cat.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Clinical Governance & Storage Vault Box */}
            <div className="p-3 rounded-[14px] bg-[#F8FBFE] border border-[#E5EDF8] space-y-2 mb-2.5 overflow-hidden">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-[750] uppercase tracking-wider text-[#6683AA] whitespace-nowrap">
                  Governance Policy
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-[700] text-[#0DAA73] bg-[#E0F6ED] px-2 py-0.5 rounded-full shrink-0">
                  <ShieldCheck className="w-3 h-3 stroke-[2.5]" />
                  Active
                </span>
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[#6683AA] shrink-0">Standard:</span>
                  <span className="font-semibold text-[#142B57] truncate text-right">ACNS · SOC 2</span>
                </div>
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[#6683AA] shrink-0">Encryption:</span>
                  <span className="font-semibold text-[#142B57] font-mono text-[10.5px] truncate text-right">AES-256-GCM</span>
                </div>
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[#6683AA] shrink-0">Audit Vault:</span>
                  <span className="font-semibold text-[#0DAA73] truncate text-right">SHA-256 Chained</span>
                </div>
              </div>

              {/* Vault Volume Bar */}
              <div className="pt-1.5 border-t border-[#EAF1F8]">
                <div className="flex items-center justify-between text-[10.5px] text-[#6683AA] mb-1">
                  <span>Log Volume</span>
                  <span className="font-semibold text-[#142B57]">1.4 GB / 10 GB</span>
                </div>
                <div className="w-full h-1.5 bg-[#E2ECF7] rounded-full overflow-hidden">
                  <div className="h-full bg-[#2878F0] rounded-full w-[14%]" />
                </div>
              </div>
            </div>

            {/* Audit Integrity Seal & Continuous Sync Box */}
            <div className="p-3 rounded-[14px] bg-[#F8FBFE] border border-[#E5EDF8] space-y-1.5 text-[11px] mb-2.5 overflow-hidden">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-[750] uppercase tracking-wider text-[#6683AA] whitespace-nowrap">
                  Integrity Seal
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-[700] text-[#2878F0] bg-[#EAF3FF] px-2 py-0.5 rounded-full shrink-0">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                  Verified
                </span>
              </div>

              <div className="space-y-1 text-[11px]">
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[#6683AA] shrink-0">Ledger Chain:</span>
                  <span className="font-mono text-[10.5px] text-[#142B57] truncate text-right">Block #84,209</span>
                </div>
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[#6683AA] shrink-0">Sync Cycle:</span>
                  <span className="font-semibold text-[#0DAA73] truncate text-right">Continuous (15m)</span>
                </div>
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <span className="text-[#6683AA] shrink-0">Legal Hold:</span>
                  <span className="font-semibold text-[#142B57] truncate text-right">SEC 17a-4 Active</span>
                </div>
              </div>
            </div>

            {/* Retention Footer */}
            <div className="pt-2.5 mt-auto border-t border-[#EAF1F8] text-[11.5px] text-[#6683AA] flex flex-wrap items-center justify-between gap-2 min-w-0">
              <span className="flex items-center gap-1.5 shrink-0">
                <span className="w-2 h-2 rounded-full bg-[#0DAA73] animate-pulse" />
                Retention
              </span>
              <span className="font-semibold text-[#142B57] truncate text-right">365 Days Rolling</span>
            </div>
          </div>

          {/* ──────────────────────────────────────────────────────────
              PANEL 2: ACTIVITY TIMELINE (Center Column)
              Smooth scrollable stream with matched 700px height
              ────────────────────────────────────────────────────────── */}
          <div className="audit-panel audit-column min-w-0">
            {/* Header: Controls, Search, Date Range, Filters */}
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 pb-3 border-b border-[#EAF1F8] mb-3">
              {/* Left: Clock Icon + Heading */}
              <div className="flex items-center gap-2 min-w-0">
                <Clock3 className="w-4.5 h-4.5 text-[#2878F0] stroke-[2.3] shrink-0" />
                <h3 className="text-[16px] xl:text-[17.5px] font-[700] text-[#142B57] tracking-tight m-0 whitespace-nowrap">
                  Activity Timeline
                </h3>
              </div>

              {/* Right: Search, Date Range, Filters */}
              <div className="flex items-center gap-1.5 shrink-0 relative">
                {/* Search toggle / field */}
                {isSearchVisible ? (
                  <div className="relative animate-in fade-in duration-100">
                    <Search className="w-3.5 h-3.5 text-[#6683AA] absolute left-2.5 top-2 pointer-events-none" />
                    <input
                      type="text"
                      autoFocus
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter..."
                      className="h-[30px] pl-7 pr-6 bg-[#F1F6FF] border border-[#DCE8F8] rounded-lg text-[12px] text-[#142B57] w-[110px] sm:w-[130px] focus:outline-none focus:border-[#2878F0]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setIsSearchVisible(false);
                      }}
                      className="absolute right-1.5 top-1.5 text-[#7D96BA] hover:text-[#142B57] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsSearchVisible(true)}
                    className="w-8 h-8 rounded-lg border border-[#DCE8F8] bg-white hover:bg-[#F2F7FF] flex items-center justify-center text-[#6683AA] hover:text-[#142B57] transition-colors cursor-pointer shadow-2xs"
                    title="Search timeline"
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                )}

                {/* Date range selector */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsDateDropdownOpen(!isDateDropdownOpen)}
                    className="h-[30px] px-2 rounded-lg border border-[#DCE8F8] bg-white hover:bg-[#F2F7FF] text-[#142B57] text-[11.5px] font-[600] flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                  >
                    <Calendar className="w-3 h-3 text-[#2878F0]" />
                    <span>{dateRange}</span>
                    <ChevronDown className="w-3 h-3 text-[#7D96BA]" />
                  </button>

                  {isDateDropdownOpen && (
                    <div className="absolute right-0 top-9 z-30 w-32 bg-white border border-[#DCE8F8] rounded-xl shadow-xl p-1 space-y-0.5 text-left animate-in fade-in duration-100">
                      {(['Today', 'Last 7 Days', 'Last 30 Days'] as const).map((range) => (
                        <button
                          key={range}
                          type="button"
                          onClick={() => {
                            setDateRange(range);
                            setIsDateDropdownOpen(false);
                            showToast(`Timeline filtered to: ${range}`);
                          }}
                          className={`w-full px-2 py-1 text-[11.5px] font-medium rounded-lg text-left transition-colors cursor-pointer ${
                            dateRange === range
                              ? 'bg-[#2878F0] text-white font-semibold'
                              : 'text-[#142B57] hover:bg-[#F2F7FF]'
                          }`}
                        >
                          {range}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Filters button */}
                <button
                  type="button"
                  onClick={() => setIsFilterModalOpen(!isFilterModalOpen)}
                  className={`h-[30px] px-2 rounded-lg border text-[11.5px] font-[600] flex items-center gap-1 transition-colors cursor-pointer shadow-2xs ${
                    roleFilter !== 'all' || statusFilter !== 'all'
                      ? 'border-[#2878F0] bg-[#EAF3FF] text-[#2878F0]'
                      : 'border-[#DCE8F8] bg-white hover:bg-[#F2F7FF] text-[#142B57]'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                  <span>Filters</span>
                  {(roleFilter !== 'all' || statusFilter !== 'all') && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#2878F0]" />
                  )}
                </button>
              </div>
            </div>

            {/* Filter popup dropdown */}
            {isFilterModalOpen && (
              <div className="p-2.5 bg-[#F8FBFE] border border-[#DCE8F8] rounded-xl flex flex-wrap items-center gap-2.5 text-[11.5px] mb-2 animate-in fade-in duration-150">
                <div className="flex items-center gap-1">
                  <span className="font-semibold text-[#6683AA]">Role:</span>
                  <select
                    value={roleFilter}
                    onChange={(e) => setRoleFilter(e.target.value)}
                    className="h-6.5 px-1.5 bg-white border border-[#DCE8F8] rounded text-[11px] text-[#142B57] focus:outline-none"
                  >
                    <option value="all">All Roles</option>
                    <option value="Neurologist">Neurologist</option>
                    <option value="EEG Technologist">EEG Technologist</option>
                    <option value="Administrator">Administrator</option>
                  </select>
                </div>

                <div className="flex items-center gap-1">
                  <span className="font-semibold text-[#6683AA]">Status:</span>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="h-6.5 px-1.5 bg-white border border-[#DCE8F8] rounded text-[11px] text-[#142B57] focus:outline-none"
                  >
                    <option value="all">All</option>
                    <option value="Success">Success</option>
                    <option value="Authorized">Authorized</option>
                    <option value="Completed">Completed</option>
                    <option value="Failed">Failed</option>
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setRoleFilter('all');
                    setStatusFilter('all');
                    setSearchQuery('');
                    setIsFilterModalOpen(false);
                    showToast('Filters cleared');
                  }}
                  className="text-[#2878F0] hover:underline text-[11px] font-semibold cursor-pointer ml-auto"
                >
                  Reset
                </button>
              </div>
            )}

            {/* Date Grouping Label: [Today] Jan 28, 2025 */}
            <div className="flex items-center justify-between mb-2 shrink-0">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full bg-[#EAF3FF] text-[#2878F0] text-[11px] font-[750] tracking-wide">
                  Today
                </span>
                <span className="text-[12px] font-[600] text-[#6683AA]">
                  Jan 28, 2025
                </span>
              </div>
              <span className="text-[11px] font-medium text-[#7D96BA]">
                {filteredEvents.length} events
              </span>
            </div>

            {/* Timeline Scrollable Container with Smooth Vertical Scroll */}
            <div className="audit-timeline-scroll flex-1 min-h-0 space-y-2.5 pr-1 pb-1 relative pl-5 before:absolute before:left-[8px] before:top-2 before:bottom-2 before:w-[2px] before:bg-[#2878F0]/30">
              {filteredEvents.length === 0 ? (
                <div className="py-16 text-center text-[#6683AA] text-[12.5px] italic">
                  No audit records matching your current filter criteria.
                </div>
              ) : (
                filteredEvents.map((evt) => {
                  const isSelected = selectedEventId === evt.id;
                  return (
                    <div
                      key={evt.id}
                      onClick={() => {
                        setSelectedEventId(evt.id);
                        setIsDetailsOpen(true);
                      }}
                      className={`audit-event-card relative group ${
                        isSelected ? 'selected' : ''
                      }`}
                    >
                      {/* Timeline Node on Left Connector */}
                      <div
                        className={`w-2.5 h-2.5 rounded-full border-2 absolute -left-[16px] top-[18px] transition-colors ${
                          isSelected
                            ? 'border-[#2878F0] bg-[#2878F0] shadow-[0_0_6px_#2878F0]'
                            : 'border-[#2878F0] bg-white group-hover:bg-[#2878F0]'
                        }`}
                      />

                      {/* Row 1: Icon (28px) + Full Title ......................... Status Badge */}
                      <div className="flex items-start justify-between gap-2.5 w-full min-w-0">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div className="shrink-0 flex items-center justify-center pt-0.5">
                            {renderEventIcon(evt.iconType, evt.status)}
                          </div>

                          <span
                            className="text-[13.5px] font-[650] text-[#142B57] leading-snug break-words"
                          >
                            {evt.description}
                          </span>
                        </div>

                        {/* Status Badge: Firmly inside card, top-right, clean and refined */}
                        <div className="shrink-0 flex justify-end pt-0.5">
                          {evt.status === 'Success' && (
                            <span className="audit-event-status bg-[#E6F8ED] text-[#088244] border border-[#BDE8CD]">
                              <Check className="w-2.5 h-2.5 stroke-[3] inline mr-1" />
                              Success
                            </span>
                          )}
                          {evt.status === 'Authorized' && (
                            <span className="audit-event-status bg-[#E6F8ED] text-[#088244] border border-[#BDE8CD]">
                              <Check className="w-2.5 h-2.5 stroke-[3] inline mr-1" />
                              Authorized
                            </span>
                          )}
                          {evt.status === 'Completed' && (
                            <span className="audit-event-status bg-[#E6F8ED] text-[#088244] border border-[#BDE8CD]">
                              <Check className="w-2.5 h-2.5 stroke-[3] inline mr-1" />
                              Completed
                            </span>
                          )}
                          {evt.status === 'Failed' && (
                            <span className="audit-event-status bg-[#FEECEC] text-[#D32F2F] border border-[#F8BDBD]">
                              <X className="w-2.5 h-2.5 stroke-[3] inline mr-1" />
                              Failed
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Row 2: Time • User on left, Role Badge on right (aligned with Status Badge above) */}
                      <div className="flex items-center justify-between gap-2.5 w-full min-w-0 pt-0.5">
                        <div className="flex items-center gap-2 pl-0 sm:pl-[42px] min-w-0 flex-1 text-[11px] text-[#6683AA] leading-none">
                          <span className="font-semibold tabular-nums text-[#4D698F] shrink-0">
                            {evt.timestamp}
                          </span>
                          <span className="text-[#B5C8DC] select-none shrink-0">•</span>
                          <span className="text-[#142B57] font-medium truncate">
                            {evt.user}
                          </span>
                        </div>

                        {/* Role Badge: flush right, precisely matching the alignment of Status Badge */}
                        <div className="shrink-0 flex justify-end">
                          {evt.role !== '—' && (
                            <span className="audit-event-role">
                              {evt.role}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Panel 2 Footer */}
            <div className="pt-2.5 mt-auto border-t border-[#EAF1F8] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6683AA] shrink-0">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#0DAA73] animate-pulse" />
                Live Stream Active
              </span>
              <span className="font-medium text-[#142B57]">
                Integrity: <strong className="text-[#0DAA73]">Verified</strong>
              </span>
            </div>
          </div>

          {/* ──────────────────────────────────────────────────────────
              PANEL 3: EVENT DETAILS (Right Column)
              Balanced metadata & proof with matched 700px height
              ────────────────────────────────────────────────────────── */}
          <div className="audit-panel audit-panel-details audit-column min-w-0">
            {isDetailsOpen ? (
              <div className="flex flex-col h-full min-h-0">
                {/* Header Row */}
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EAF1F8] mb-3 shrink-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="text-[17px] xl:text-[18px] font-[700] text-[#142B57] tracking-tight m-0 whitespace-nowrap">
                      Event Details
                    </h3>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => handleCopyId(selectedEvent.id, e)}
                      className="p-1.5 rounded-lg text-[#7D96BA] hover:text-[#2878F0] hover:bg-[#F2F7FF] transition-colors cursor-pointer"
                      title="Copy Event ID"
                    >
                      {copiedId === selectedEvent.id ? (
                        <Check className="w-4 h-4 text-[#0DAA73]" />
                      ) : (
                        <Copy className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsDetailsOpen(false)}
                      className="p-1.5 rounded-lg text-[#7D96BA] hover:text-[#142B57] hover:bg-[#F2F7FF] transition-colors cursor-pointer"
                      title="Minimize details"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Selected Event Summary Box */}
                <div className="flex items-center gap-3 p-2.5 rounded-[14px] bg-[#F8FBFE] border border-[#E5EDF8] mb-2.5 shrink-0">
                  <div className="w-9 h-9 rounded-xl bg-[#D8F7E8] text-[#078A4B] flex items-center justify-center shrink-0 shadow-2xs">
                    {selectedEvent.status === 'Failed' ? (
                      <ShieldAlert className="w-4.5 h-4.5 stroke-[2.4]" />
                    ) : (
                      <LogIn className="w-4.5 h-4.5 stroke-[2.4]" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <h4
                      className="text-[13.5px] font-[700] text-[#142B57] m-0 leading-snug break-words"
                    >
                      {selectedEvent.description}
                    </h4>
                    <span className="text-[11px] font-mono text-[#6683AA]">
                      {selectedEvent.id}
                    </span>
                  </div>

                  <span
                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-[700] ${
                      selectedEvent.status === 'Failed'
                        ? 'bg-[#FFE1E1] text-[#D92D20]'
                        : 'bg-[#D8F7E8] text-[#078A4B]'
                    }`}
                  >
                    {selectedEvent.status === 'Failed' ? (
                      <X className="w-2.5 h-2.5 stroke-[3]" />
                    ) : (
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    )}
                    {selectedEvent.status}
                  </span>
                </div>

                {/* Structured Detail Rows */}
                <div className="text-[12.5px] space-y-0.5 mb-2.5 flex-1 min-h-0 overflow-y-auto pr-1">
                  {/* User */}
                  <div className="audit-detail-row">
                    <span className="audit-detail-label">
                      <UserRound className="w-3.5 h-3.5 text-[#7D96BA] shrink-0" />
                      <span>User</span>
                    </span>
                    <span className="audit-detail-value" title={`${selectedEvent.user} (${selectedEvent.userId})`}>
                      {selectedEvent.user} ({selectedEvent.userId})
                    </span>
                  </div>

                  {/* Role */}
                  <div className="audit-detail-row">
                    <span className="audit-detail-label">
                      <Settings className="w-3.5 h-3.5 text-[#7D96BA] shrink-0" />
                      <span>Role</span>
                    </span>
                    <span className="audit-detail-value">
                      {selectedEvent.role}
                    </span>
                  </div>

                  {/* Timestamp */}
                  <div className="audit-detail-row">
                    <span className="audit-detail-label">
                      <Calendar className="w-3.5 h-3.5 text-[#7D96BA] shrink-0" />
                      <span>Timestamp</span>
                    </span>
                    <span className="audit-detail-value tabular-nums" title={selectedEvent.fullTimestamp}>
                      {selectedEvent.fullTimestamp}
                    </span>
                  </div>

                  {/* Resource */}
                  <div className="audit-detail-row">
                    <span className="audit-detail-label">
                      <Layers className="w-3.5 h-3.5 text-[#7D96BA] shrink-0" />
                      <span>Resource</span>
                    </span>
                    <span className="audit-detail-value" title={selectedEvent.resource}>
                      {selectedEvent.resource}
                    </span>
                  </div>

                  {/* IP Address */}
                  <div className="audit-detail-row">
                    <span className="audit-detail-label">
                      <Monitor className="w-3.5 h-3.5 text-[#7D96BA] shrink-0" />
                      <span>IP Address</span>
                    </span>
                    <span className="audit-detail-value font-mono tabular-nums">
                      {selectedEvent.ipAddress}
                    </span>
                  </div>

                  {/* Device */}
                  <div className="audit-detail-row">
                    <span className="audit-detail-label">
                      <Laptop className="w-3.5 h-3.5 text-[#7D96BA] shrink-0" />
                      <span>Device</span>
                    </span>
                    <span className="audit-detail-value" title={selectedEvent.device}>
                      {selectedEvent.device}
                    </span>
                  </div>

                  {/* Details */}
                  <div className="audit-detail-row !border-b-0">
                    <span className="audit-detail-label">
                      <Info className="w-3.5 h-3.5 text-[#7D96BA] shrink-0" />
                      <span>Details</span>
                    </span>
                    <span className="audit-detail-value font-[500] leading-snug">
                      {selectedEvent.details}
                    </span>
                  </div>
                </div>

                {/* Cryptographic Proof Section */}
                <div className="audit-proof-section space-y-1.5 text-[11px] mb-2.5 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="font-[750] uppercase tracking-wider text-[#6683AA] text-[10px]">
                      Cryptographic Proof
                    </span>
                    <span className="text-[#0DAA73] font-semibold flex items-center gap-1 text-[10.5px]">
                      <ShieldCheck className="w-3 h-3 stroke-[2.5]" />
                      Tamper-Evident
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#6683AA]">Digest SHA-256:</span>
                    <div className="flex items-center gap-1 font-mono text-[10px] text-[#142B57] bg-white px-1.5 py-0.5 rounded border border-[#E2ECF7]">
                      <span>e3b0c442...98fc</span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
                          setCopiedHash(true);
                          showToast('Payload SHA-256 copied');
                          setTimeout(() => setCopiedHash(false), 2000);
                        }}
                        className="text-[#6683AA] hover:text-[#2878F0] cursor-pointer"
                        title="Copy SHA-256 Hash"
                      >
                        {copiedHash ? (
                          <Check className="w-2.5 h-2.5 text-[#0DAA73]" />
                        ) : (
                          <Copy className="w-2.5 h-2.5" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-[10.5px] text-[#6683AA]">
                    <span>Signature Scheme:</span>
                    <span className="font-mono text-[#142B57] font-semibold">ECDSA-P256-SHA256</span>
                  </div>
                </div>

                {/* Quick Actions Buttons */}
                <div className="grid grid-cols-2 gap-2 mb-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => showToast('Exporting encrypted audit payload (JSON)...')}
                    className="py-1.5 px-2 bg-[#F1F6FF] hover:bg-[#E2EDFF] text-[#2878F0] font-semibold rounded-lg text-[11.5px] transition-colors flex items-center justify-center gap-1 cursor-pointer border border-[#D5E4F8]"
                  >
                    <Copy className="w-3 h-3" />
                    Export JSON
                  </button>
                  <button
                    type="button"
                    onClick={() => showToast(`Verified signature for ${selectedEvent.id}: Block #84,209`)}
                    className="py-1.5 px-2 bg-[#F1F6FF] hover:bg-[#E2EDFF] text-[#0DAA73] font-semibold rounded-lg text-[11.5px] transition-colors flex items-center justify-center gap-1 cursor-pointer border border-[#D5E4F8]"
                  >
                    <ShieldCheck className="w-3 h-3" />
                    Verify Chain
                  </button>
                </div>

                {/* Panel 3 Footer */}
                <div className="pt-2.5 mt-auto border-t border-[#EAF1F8] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6683AA] shrink-0">
                  <span>Immutable Record</span>
                  <span className="font-semibold text-[#0DAA73] flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" />
                    Signed & Verified
                  </span>
                </div>
              </div>
            ) : (
              /* Minimized Placeholder inside Column 3 to retain strict 3-column equal layout */
              <div className="flex flex-col h-full items-center justify-between text-center">
                <div className="w-full flex items-center justify-between pb-3 border-b border-[#EAF1F8] mb-3">
                  <h3 className="text-[17px] xl:text-[18px] font-[700] text-[#142B57] tracking-tight m-0">
                    Event Details
                  </h3>
                  <span className="text-[11px] font-semibold text-[#6683AA] bg-[#F1F6FD] px-2 py-0.5 rounded-full">
                    Standby
                  </span>
                </div>

                <div className="my-auto py-6 flex flex-col items-center max-w-[240px] space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-[#F0F6FF] text-[#2878F0] flex items-center justify-center shadow-xs">
                    <ShieldCheck className="w-7 h-7 stroke-[2]" />
                  </div>
                  <div>
                    <h4 className="text-[15px] font-[700] text-[#142B57] m-0">
                      No Event Selected
                    </h4>
                    <p className="text-[12px] text-[#6683AA] mt-1 leading-snug">
                      Select any event from the activity timeline to inspect full cryptographic proof, metadata, and audit verification.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDetailsOpen(true)}
                    className="px-4 py-2 bg-[#2878F0] hover:bg-[#1E66D0] text-white rounded-xl text-[12px] font-semibold transition-colors shadow-xs cursor-pointer"
                  >
                    View Selected Event
                  </button>
                </div>

                <div className="w-full pt-2.5 border-t border-[#EAF1F8] flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#6683AA]">
                  <span>Audit Verification System</span>
                  <span className="font-semibold text-[#0DAA73]">Ready</span>
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
