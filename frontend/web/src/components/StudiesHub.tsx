/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Layers,
  TrendingUp,
  Clock,
  CheckCircle2,
  Plus,
  Search,
  List,
  Grid,
  ChevronRight,
  ChevronLeft,
  Calendar,
  ExternalLink,
  MoreVertical,
  Activity,
  Info,
  Check,
  X,
  SlidersHorizontal,
  Play,
  Pause,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  FileText,
  AlertTriangle,
  Sparkles,
  ShieldCheck,
  Printer,
  Share2,
  Copy,
  RefreshCw,
  Sliders,
  Filter,
} from 'lucide-react';
import { StudyHubItem, StudiesPageStatus } from '../types/dashboard';

interface StudiesHubProps {
  studies: StudyHubItem[];
  onCreateStudy: () => void;
  onOpenStudy: (studyId: string) => void;
  onFilterRangeChange?: (filter: string) => void;
}

type StudyTab = 'overview' | 'eeg-viewer' | 'ai-analysis' | 'events' | 'report';

interface EEGEvent {
  id: string;
  timestamp: string;
  timeSeconds: number;
  duration: string;
  type: string;
  channels: string;
  amplitude: string;
  status: 'Pending Review' | 'Accepted' | 'Rejected';
  notes?: string;
}

export const StudiesHub: React.FC<StudiesHubProps> = ({
  studies,
  onCreateStudy,
  onOpenStudy,
  onFilterRangeChange,
}) => {
  const [selectedStudyId, setSelectedStudyId] = useState<string>(
    studies[0]?.id || 'NV-S1842'
  );

  // If a new study was added to the top of the list, automatically switch selection to it
  useEffect(() => {
    if (studies[0] && studies[0].id !== selectedStudyId && studies[0].analysisResponse) {
      setSelectedStudyId(studies[0].id);
      setActiveTab('ai-analysis');
    }
  }, [studies]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<
    'all' | 'active' | 'pending' | 'completed'
  >('all');
  const [activeTab, setActiveTab] = useState<StudyTab>('overview');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [currentPage, setCurrentPage] = useState(1);

  // Advanced Filter Modal State
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filterStudyType, setFilterStudyType] = useState<string>('all');
  const [filterDateRange, setFilterDateRange] = useState<string>('all');

  // More Options Menu State
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  // In-Hub Toast State
  const [hubToast, setHubToast] = useState<string | null>(null);

  const showHubToast = (msg: string) => {
    setHubToast(msg);
    setTimeout(() => {
      setHubToast(null);
    }, 3200);
  };

  // Close more menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Ensure page scroll starts cleanly at top upon navigation
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  // Calculate dynamic counts from actual studies dataset
  const filterCounts = useMemo(() => {
    const all = studies.length;
    const active = studies.filter((s) => s.status === 'Active').length;
    const pending = studies.filter((s) => s.status === 'Pending Review').length;
    const completed = studies.filter((s) => s.status === 'Completed').length;
    return { all, active, pending, completed };
  }, [studies]);

  // Filter studies based on selected category, text query, and advanced criteria
  const filteredStudies = useMemo(() => {
    return studies.filter((study) => {
      // Category filter
      if (selectedFilter === 'active' && study.status !== 'Active') return false;
      if (selectedFilter === 'pending' && study.status !== 'Pending Review') return false;
      if (selectedFilter === 'completed' && study.status !== 'Completed') return false;

      // Study type filter
      if (filterStudyType !== 'all' && study.studyType !== filterStudyType) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          study.id.toLowerCase().includes(q) ||
          study.patientName.toLowerCase().includes(q) ||
          study.indication.toLowerCase().includes(q) ||
          study.patientId.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [studies, selectedFilter, filterStudyType, searchQuery]);

  // Selected study item
  const selectedStudy = useMemo(() => {
    return studies.find((s) => s.id === selectedStudyId) || studies[0];
  }, [studies, selectedStudyId]);

  // Local Events state for the selected study
  const [eventsData, setEventsData] = useState<Record<string, EEGEvent[]>>({
    'NV-S1842': [
      {
        id: 'evt-101',
        timestamp: '00:04:12.3',
        timeSeconds: 252.3,
        duration: '2.4s',
        type: 'Polyspike-and-Wave Discharge',
        channels: 'T3 - T5 Focus',
        amplitude: '142 µV',
        status: 'Accepted',
        notes: 'Correlates with patient left facial twitching noted in telemetry log.',
      },
      {
        id: 'evt-102',
        timestamp: '00:14:22.8',
        timeSeconds: 862.8,
        duration: '4.1s',
        type: 'Focal Temporal Sharp Wave',
        channels: 'F7 - T3, T3 - T5',
        amplitude: '98 µV',
        status: 'Pending Review',
        notes: 'Possible interictal epileptiform activity.',
      },
      {
        id: 'evt-103',
        timestamp: '00:18:05.1',
        timeSeconds: 1085.1,
        duration: '1.8s',
        type: 'Frontal Intermittent Delta (FIRDA)',
        channels: 'Fp1, Fp2',
        amplitude: '64 µV',
        status: 'Rejected',
        notes: 'Ocular blink artifact rejected by clinician review.',
      },
      {
        id: 'evt-104',
        timestamp: '00:23:45.6',
        timeSeconds: 1425.6,
        duration: '3.2s',
        type: 'Rhythmic Temporal Theta Burst',
        channels: 'T3 - T5, T5 - O1',
        amplitude: '116 µV',
        status: 'Accepted',
        notes: 'Subclinical epileptiform seizure pattern.',
      },
    ],
    'NV-S1841': [
      {
        id: 'evt-201',
        timestamp: '00:12:30.4',
        timeSeconds: 750.4,
        duration: '5.2s',
        type: 'Nocturnal Frontal Sharp Wave Complex',
        channels: 'F3 - C3, F4 - C4',
        amplitude: '124 µV',
        status: 'Pending Review',
        notes: 'Occurred during Stage N2 sleep transition.',
      },
    ],
  });

  const currentStudyEvents = eventsData[selectedStudy.id] || [
    {
      id: `evt-${selectedStudy.id}-1`,
      timestamp: '00:08:15.0',
      timeSeconds: 495,
      duration: '3.0s',
      type: 'Interictal Sharp Transient',
      channels: 'Standard 10-20 Montage',
      amplitude: '85 µV',
      status: 'Pending Review',
      notes: 'Automated AI detection candidate.',
    },
  ];

  const handleUpdateEventStatus = (
    eventId: string,
    newStatus: 'Pending Review' | 'Accepted' | 'Rejected'
  ) => {
    setEventsData((prev) => {
      const list = prev[selectedStudy.id] || currentStudyEvents;
      const updated = list.map((ev) =>
        ev.id === eventId ? { ...ev, status: newStatus } : ev
      );
      return { ...prev, [selectedStudy.id]: updated };
    });
    showHubToast(`Event ${eventId} marked as ${newStatus}`);
  };

  // Status badge styling adhering strictly to §1.4
  const renderStatusBadge = (status: StudiesPageStatus) => {
    switch (status) {
      case 'Active':
        return (
          <span className="inline-flex items-center gap-1.5 h-[28px] px-[10px] rounded-[18px] bg-[#DDF5E9] text-[#16834B] text-[11.5px] font-[600] whitespace-nowrap shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#16A05D] shrink-0" />
            Active
          </span>
        );
      case 'Pending Review':
        return (
          <span className="inline-flex items-center gap-1.5 h-[28px] px-[10px] rounded-[18px] bg-[#FFF0D9] text-[#B66A00] text-[11.5px] font-[600] whitespace-nowrap shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#E49A19] shrink-0" />
            Pending Review
          </span>
        );
      case 'Completed':
        return (
          <span className="inline-flex items-center gap-1.5 h-[28px] px-[10px] rounded-[18px] bg-[#DDF5E9] text-[#16834B] text-[11.5px] font-[600] whitespace-nowrap shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#16A05D] shrink-0" />
            Completed
          </span>
        );
      default:
        return null;
    }
  };

  const tabs: { id: StudyTab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'eeg-viewer', label: 'EEG Viewer' },
    { id: 'ai-analysis', label: 'AI Analysis' },
    { id: 'events', label: 'Events' },
    { id: 'report', label: 'Report' },
  ];

  return (
    <div className="w-full flex flex-col min-w-0 bg-[#EDF4FC]">
      {/* Toast Notification Banner */}
      {hubToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-[#10234B] text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-[13px] border border-white/10 animate-in slide-in-from-bottom-3 duration-200">
          <CheckCircle2 className="w-4 h-4 text-[#39C8DD] shrink-0" />
          <span>{hubToast}</span>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────
          1. STUDIES HERO SECTION (~231px)
          ──────────────────────────────────────────────────────────── */}
      <section className="relative w-full overflow-hidden bg-gradient-to-r from-[#071F43] via-[#0B3975] to-[#101F5D] pt-7 pb-6 px-4 sm:px-6 lg:px-8 shadow-[0_6px_24px_rgba(7,31,67,0.35)] shrink-0">
        <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-75">
          <svg
            className="w-full h-full object-cover"
            viewBox="0 0 1440 240"
            fill="none"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="waveGlowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#00C5F5" stopOpacity="0" />
                <stop offset="30%" stopColor="#00C5F5" stopOpacity="0.5" />
                <stop offset="65%" stopColor="#3D8EFF" stopOpacity="0.8" />
                <stop offset="85%" stopColor="#425AF0" stopOpacity="0.4" />
                <stop offset="100%" stopColor="#071F43" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="waveSubtleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.05" />
                <stop offset="50%" stopColor="#00C5F5" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.05" />
              </linearGradient>
              <filter id="neonGlow" x="-20%" y="-20%" width="140%" height="140%">
                <feGaussianBlur stdDeviation="6" result="blur" />
                <feComposite in="SourceGraphic" in2="blur" operator="over" />
              </filter>
            </defs>

            <path
              d="M 500,140 C 650,40 850,210 1050,90 C 1200,10 1350,110 1440,70"
              stroke="url(#waveSubtleGrad)"
              strokeWidth="6"
              fill="none"
            />
            <path
              d="M 480,130 C 620,40 760,180 940,95 C 1080,25 1240,130 1440,65"
              stroke="url(#waveGlowGrad)"
              strokeWidth="2.75"
              fill="none"
              filter="url(#neonGlow)"
            />
            <path
              d="M 640,90 C 740,165 890,75 1040,110 C 1180,145 1310,40 1440,75"
              stroke="#00C5F5"
              strokeWidth="1.2"
              strokeOpacity="0.55"
              fill="none"
            />
          </svg>
        </div>

        <div className="max-w-[1360px] mx-auto w-full relative z-10 flex flex-col space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <span className="text-[11px] font-bold tracking-[1.6px] text-[#A9D4FF] uppercase block mb-1.5">
                CLINICAL WORKSPACE
              </span>
              <h1 className="text-[40px] sm:text-[46px] font-[750] text-white tracking-tight leading-none">
                Studies
              </h1>
              <p className="text-[14px] text-[#C4DCF8] mt-2 font-normal">
                Review, analyze, and manage EEG studies across your patient cohort.
              </p>
            </div>

            <button
              type="button"
              onClick={onCreateStudy}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-gradient-to-r from-[#079FEF] to-[#425AF0] text-white font-semibold text-[14px] shadow-[0_4px_22px_rgba(7,159,239,0.45)] hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-5 h-5 text-white stroke-[2.5]" />
              <span>New Study & Upload</span>
            </button>
          </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
            <div
              onClick={() => setSelectedFilter('all')}
              className="bg-[#082147]/75 backdrop-blur-md rounded-[18px] border border-[#00C5F5]/60 p-3.5 2xl:p-4 h-full min-w-0 flex items-center gap-3.5 2xl:gap-4 shadow-[0_4px_16px_rgba(0,0,0,0.25)] hover:border-[#00C5F5] transition-colors cursor-pointer"
            >
              <div className="w-11 h-11 rounded-full bg-[#07325D] border border-[#00C5F5]/40 flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5 text-[#00C5F5]" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[24px] 2xl:text-[25px] font-bold text-white tracking-tight leading-none block tabular-nums whitespace-nowrap">
                  1,842
                </span>
                <span className="text-[12.5px] text-[#A3C2E8] font-medium mt-1 block whitespace-nowrap truncate">
                  Total Studies
                </span>
              </div>
            </div>

            <div
              onClick={() => setSelectedFilter('active')}
              className="bg-[#082147]/75 backdrop-blur-md rounded-[18px] border border-[#16A36A]/50 p-3.5 2xl:p-4 h-full min-w-0 flex items-center gap-3.5 2xl:gap-4 shadow-[0_4px_16px_rgba(0,0,0,0.25)] hover:border-[#16A36A] transition-colors cursor-pointer"
            >
              <div className="w-11 h-11 rounded-full bg-[#083A31] border border-[#16A36A]/40 flex items-center justify-center shrink-0">
                <TrendingUp className="w-5 h-5 text-[#18E08C]" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[24px] 2xl:text-[25px] font-bold text-white tracking-tight leading-none block tabular-nums whitespace-nowrap">
                  42
                </span>
                <span className="text-[12.5px] text-[#A3C2E8] font-medium mt-1 block whitespace-nowrap truncate">
                  Active Studies
                </span>
              </div>
            </div>

            <div
              onClick={() => setSelectedFilter('pending')}
              className="bg-[#082147]/75 backdrop-blur-md rounded-[18px] border border-[#8560E8]/50 p-3.5 2xl:p-4 h-full min-w-0 flex items-center gap-3.5 2xl:gap-4 shadow-[0_4px_16px_rgba(0,0,0,0.25)] hover:border-[#8560E8] transition-colors cursor-pointer"
            >
              <div className="w-11 h-11 rounded-full bg-[#241A4E] border border-[#8560E8]/40 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-[#A680FF]" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[24px] 2xl:text-[25px] font-bold text-white tracking-tight leading-none block tabular-nums whitespace-nowrap">
                  28
                </span>
                <span className="text-[12.5px] text-[#A3C2E8] font-medium mt-1 block whitespace-nowrap truncate">
                  Pending Review
                </span>
              </div>
            </div>

            <div
              onClick={() => setSelectedFilter('completed')}
              className="bg-[#082147]/75 backdrop-blur-md rounded-[18px] border border-[#2469D1]/60 p-3.5 2xl:p-4 h-full min-w-0 flex items-center gap-3.5 2xl:gap-4 shadow-[0_4px_16px_rgba(0,0,0,0.25)] hover:border-[#3D8EFF] transition-colors cursor-pointer"
            >
              <div className="w-11 h-11 rounded-full bg-[#0B2C58] border border-[#2469D1]/40 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5 text-[#3D8EFF]" />
              </div>
              <div className="min-w-0 flex-1">
                <span className="text-[24px] 2xl:text-[25px] font-bold text-white tracking-tight leading-none block tabular-nums whitespace-nowrap">
                  1,712
                </span>
                <span className="text-[12.5px] text-[#A3C2E8] font-medium mt-1 block whitespace-nowrap truncate">
                  Completed
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ────────────────────────────────────────────────────────────
          2. MAIN WORKSPACE: TWO-PANEL TWO-COLUMN RATIO (§6)
          ──────────────────────────────────────────────────────────── */}
      <div className="w-full px-4 sm:px-6 lg:px-8 py-6 min-w-0">
        <div className="max-w-[1360px] mx-auto w-full grid grid-cols-1 xl:grid-cols-[360px_minmax(0,1fr)] 2xl:grid-cols-[380px_minmax(0,1fr)] gap-5 items-stretch min-w-0">
          {/* ══════════════════════════════════════════════════════════
              LEFT PANEL: STUDY DIRECTORY
              ══════════════════════════════════════════════════════════ */}
          <div className="bg-white rounded-[22px] border border-[#D8E4F2] shadow-[0_4px_24px_rgba(30,70,120,0.06)] p-4 sm:p-6 flex flex-col space-y-4 min-w-0">
            {/* Header (§3): Title on left + View controls on right */}
            <div className="flex items-center justify-between h-[40px] shrink-0">
              <h2 className="text-[23px] sm:text-[24px] font-[750] text-[#10234B] tracking-tight leading-none">
                Study Directory
              </h2>

              <div className="flex items-center gap-1.5 p-1 bg-[#F4F7FC] rounded-[10px] border border-[#DCE7F6]">
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`w-[36px] h-[36px] rounded-[8px] flex items-center justify-center transition-colors cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-[#2469D1] text-white shadow-xs'
                      : 'text-[#536A8A] hover:text-[#10234B]'
                  }`}
                  title="List View"
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  className={`w-[36px] h-[36px] rounded-[8px] flex items-center justify-center transition-colors cursor-pointer ${
                    viewMode === 'grid'
                      ? 'bg-[#2469D1] text-white shadow-xs'
                      : 'text-[#536A8A] hover:text-[#10234B]'
                  }`}
                  title="Grid View"
                >
                  <Grid className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filter Pills Row (§4): Dynamic counts */}
            <div
              className="flex items-center gap-2 w-full overflow-x-auto overflow-y-hidden whitespace-nowrap scrollbar-none pb-0.5 shrink-0"
              style={{ scrollbarWidth: 'none' }}
            >
              <button
                type="button"
                onClick={() => setSelectedFilter('all')}
                className={`h-[39px] px-[14px] rounded-full text-[11.5px] font-[600] shrink-0 transition-colors cursor-pointer ${
                  selectedFilter === 'all'
                    ? 'bg-[#2469D1] text-white shadow-xs'
                    : 'bg-[#F4F7FC] border border-[#DCE7F6] text-[#536A8A] hover:bg-[#EBF2FC]'
                }`}
              >
                All Studies ({filterCounts.all})
              </button>
              <button
                type="button"
                onClick={() => setSelectedFilter('active')}
                className={`h-[39px] px-[14px] rounded-full text-[11.5px] font-[600] shrink-0 transition-colors cursor-pointer ${
                  selectedFilter === 'active'
                    ? 'bg-[#2469D1] text-white shadow-xs'
                    : 'bg-[#F4F7FC] border border-[#DCE7F6] text-[#536A8A] hover:bg-[#EBF2FC]'
                }`}
              >
                Active ({filterCounts.active})
              </button>
              <button
                type="button"
                onClick={() => setSelectedFilter('pending')}
                className={`h-[39px] px-[14px] rounded-full text-[11.5px] font-[600] shrink-0 transition-colors cursor-pointer ${
                  selectedFilter === 'pending'
                    ? 'bg-[#2469D1] text-white shadow-xs'
                    : 'bg-[#F4F7FC] border border-[#DCE7F6] text-[#536A8A] hover:bg-[#EBF2FC]'
                }`}
              >
                Pending Review ({filterCounts.pending})
              </button>
              <button
                type="button"
                onClick={() => setSelectedFilter('completed')}
                className={`h-[39px] px-[14px] rounded-full text-[11.5px] font-[600] shrink-0 transition-colors cursor-pointer ${
                  selectedFilter === 'completed'
                    ? 'bg-[#2469D1] text-white shadow-xs'
                    : 'bg-[#F4F7FC] border border-[#DCE7F6] text-[#536A8A] hover:bg-[#EBF2FC]'
                }`}
              >
                Completed ({filterCounts.completed})
              </button>
            </div>

            {/* Study Search Field (§5) */}
            <div className="grid grid-cols-[minmax(0,1fr)_44px] gap-[10px] w-full shrink-0">
              <div className="relative flex items-center min-w-0">
                <Search className="w-4 h-4 text-[#8EA5C0] absolute left-3.5 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search by study ID, patient, or indication..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-[44px] pl-10 pr-3 bg-[#F3F7FD] border border-[#D8E5F5] rounded-[13px] text-[13px] text-[#10234B] placeholder-[#8EA5C0] focus:outline-none focus:border-[#2469D1] focus:bg-white transition-colors min-w-0"
                />
              </div>
              <button
                type="button"
                onClick={() => setIsFilterOpen(!isFilterOpen)}
                className={`w-[44px] h-[44px] rounded-[12px] border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                  isFilterOpen || filterStudyType !== 'all'
                    ? 'bg-[#2469D1] border-[#2469D1] text-white'
                    : 'bg-[#F3F7FD] border-[#D8E5F5] text-[#536A8A] hover:text-[#10234B] hover:bg-[#EEF5FD]'
                }`}
                title="Filter options"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>

            {/* Filter Popover Panel */}
            {isFilterOpen && (
              <div className="p-4 bg-[#F8FBFE] border border-[#D8E5F5] rounded-[14px] space-y-3 animate-in fade-in duration-150">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-[700] text-[#10234B] flex items-center gap-2">
                    <Filter className="w-4 h-4 text-[#2469D1]" />
                    Filter Studies
                  </span>
                  <button
                    onClick={() => setIsFilterOpen(false)}
                    className="p-1 rounded text-[#7890AE] hover:text-[#10234B]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3 text-[12px]">
                  <div>
                    <label className="block text-[#536A8A] mb-1 font-medium">Study Type</label>
                    <select
                      value={filterStudyType}
                      onChange={(e) => setFilterStudyType(e.target.value)}
                      className="w-full h-8 px-2 bg-white border border-[#D8E5F5] rounded-lg text-[#10234B]"
                    >
                      <option value="all">All Study Types</option>
                      <option value="Routine EEG">Routine EEG</option>
                      <option value="Sleep-Deprived EEG">Sleep-Deprived EEG</option>
                      <option value="Long-Term Video EEG">Long-Term Video EEG</option>
                      <option value="ICU Continuous EEG">ICU Continuous EEG</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[#536A8A] mb-1 font-medium">Date Range</label>
                    <select
                      value={filterDateRange}
                      onChange={(e) => setFilterDateRange(e.target.value)}
                      className="w-full h-8 px-2 bg-white border border-[#D8E5F5] rounded-lg text-[#10234B]"
                    >
                      <option value="all">All Dates</option>
                      <option value="7d">Last 7 Days</option>
                      <option value="30d">Last 30 Days</option>
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#E5EEF8]">
                  <button
                    type="button"
                    onClick={() => {
                      setFilterStudyType('all');
                      setFilterDateRange('all');
                      setSelectedFilter('all');
                      showHubToast('Filters reset to default.');
                    }}
                    className="px-3 py-1 text-[12px] font-semibold text-[#536A8A] hover:text-[#10234B]"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsFilterOpen(false);
                      showHubToast('Applied filter parameters.');
                    }}
                    className="px-3 py-1 bg-[#2469D1] text-white text-[12px] font-semibold rounded-lg shadow-xs"
                  >
                    Apply Filters
                  </button>
                </div>
              </div>
            )}

            {/* Study Records: List or Grid View */}
            {viewMode === 'list' ? (
              <div className="space-y-[6px] pt-1 flex-1">
                {filteredStudies.map((study) => {
                  const isSelected = study.id === selectedStudyId;
                  return (
                    <div
                      key={study.id}
                      onClick={() => setSelectedStudyId(study.id)}
                      className={`grid grid-cols-[40px_minmax(0,1fr)_auto_14px] sm:grid-cols-[44px_minmax(0,1fr)_auto_16px] items-center gap-2.5 sm:gap-3 w-full min-h-[78px] p-2.5 sm:p-3 rounded-[14px] transition-all cursor-pointer select-none ${
                        isSelected
                          ? 'bg-[#EDF5FF] border border-[#A9CEFF] border-l-[3px] border-l-[#2475E0] shadow-xs'
                          : 'bg-white border border-[#E5EEF8] hover:bg-[#F6FAFF] hover:border-[#CFE2FA]'
                      }`}
                    >
                      {/* Column 1: EEG Icon (42x42px, §1.5) */}
                      <div className="w-[42px] h-[42px] rounded-[12px] bg-[#EAF2FC] flex items-center justify-center shrink-0">
                        <Activity className="w-[21px] h-[21px] text-[#2469D1]" />
                      </div>

                      {/* Column 2: Content Container (.study-row-content) */}
                      <div className="flex flex-col justify-center gap-[5px] min-w-0">
                        <span className="text-[13px] font-[700] text-[#10234B] leading-none whitespace-nowrap">
                          {study.id}
                        </span>
                        <span className="text-[12.5px] font-[500] text-[#536A8A] leading-none truncate">
                          {study.patientName}
                        </span>
                        <div className="text-[11.5px] text-[#7890AE] flex items-center gap-1.5 leading-none min-w-0">
                          <span className="truncate">{study.indication}</span>
                          <span className="shrink-0 text-[#9BB1CA]">·</span>
                          <span className="shrink-0 whitespace-nowrap">{study.studyDate}</span>
                        </div>
                      </div>

                      {/* Column 3: Status Badge (§1.4) */}
                      <div className="shrink-0">{renderStatusBadge(study.status)}</div>

                      {/* Column 4: Chevron (§1.6) */}
                      <div className="w-4 h-4 flex items-center justify-center shrink-0">
                        <ChevronRight
                          className={`w-4 h-4 ${
                            isSelected ? 'text-[#2469D1]' : 'text-[#7890AE]'
                          }`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Grid View Mode */
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 flex-1">
                {filteredStudies.map((study) => {
                  const isSelected = study.id === selectedStudyId;
                  return (
                    <div
                      key={study.id}
                      onClick={() => setSelectedStudyId(study.id)}
                      className={`p-3.5 rounded-[14px] transition-all cursor-pointer select-none flex flex-col justify-between space-y-3 ${
                        isSelected
                          ? 'bg-[#EDF5FF] border border-[#A9CEFF] border-t-[3px] border-t-[#2475E0] shadow-xs'
                          : 'bg-white border border-[#E5EEF8] hover:bg-[#F6FAFF] hover:border-[#CFE2FA]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-[#EAF2FC] flex items-center justify-center text-[#2469D1]">
                            <Activity className="w-4 h-4" />
                          </div>
                          <span className="text-[13px] font-[700] text-[#10234B]">{study.id}</span>
                        </div>
                        {renderStatusBadge(study.status)}
                      </div>
                      <div>
                        <span className="text-[13px] font-[600] text-[#10234B] block leading-tight">
                          {study.patientName}
                        </span>
                        <span className="text-[11.5px] text-[#536A8A] block mt-0.5 truncate">
                          {study.indication}
                        </span>
                      </div>
                      <div className="pt-2 border-t border-[#EAF1F8] flex items-center justify-between text-[11px] text-[#7890AE]">
                        <span>{study.studyType}</span>
                        <span>{study.studyDate}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {filteredStudies.length === 0 && (
              <div className="py-12 text-center text-[#6B82A0]">
                <p className="text-[13px] font-medium">No studies match your filter.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedFilter('all');
                    setFilterStudyType('all');
                  }}
                  className="mt-2 text-[#2469D1] text-[12px] font-semibold hover:underline"
                >
                  Clear search and filters
                </button>
              </div>
            )}

            {/* Pagination Footer (§9) */}
            <div className="pt-3 border-t border-[#EAF1F8] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[12px] text-[#6B82A0] shrink-0">
              <span>
                Showing 1–{filteredStudies.length} of {filterCounts.all} studies
              </span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6B82A0] hover:bg-[#EDF4FC] hover:text-[#10234B] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  title="Previous page"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {[1, 2, 3, 4, 5].map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    className={`w-7 h-7 rounded-lg text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                      currentPage === page
                        ? 'bg-[#2469D1] text-white shadow-xs'
                        : 'text-[#536A8A] hover:bg-[#EDF4FC] hover:text-[#10234B]'
                    }`}
                  >
                    {page}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={currentPage === 5}
                  onClick={() => setCurrentPage((p) => Math.min(5, p + 1))}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6B82A0] hover:bg-[#EDF4FC] hover:text-[#10234B] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  title="Next page"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════
              RIGHT PANEL: SELECTED STUDY WORKSPACE
              ══════════════════════════════════════════════════════════ */}
          <div className="bg-white rounded-[22px] border border-[#D8E4F2] shadow-[0_4px_24px_rgba(30,70,120,0.06)] p-4 sm:p-6 flex flex-col space-y-6 min-w-0">
            {/* Header (§7): 64x64 Icon + Study ID + Status + Patient details + Open Study button */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-1 shrink-0">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 rounded-[16px] bg-[#EAF2FC] border border-[#D0E2F7] flex items-center justify-center shrink-0 shadow-xs">
                  <Activity className="w-8 h-8 text-[#2469D1] stroke-[2.2]" />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <h3 className="text-[24px] sm:text-[25px] font-[750] text-[#10234B] tracking-tight leading-none">
                      {selectedStudy.id}
                    </h3>
                    {renderStatusBadge(selectedStudy.status)}
                  </div>
                  <div className="text-[13px] text-[#536A8A] mt-2 font-medium flex items-center gap-1.5 flex-wrap">
                    <span>{selectedStudy.patientName} ({selectedStudy.patientId})</span>
                    <span className="text-[#9BB1CA]">·</span>
                    <span>{selectedStudy.patientGender}</span>
                    <span className="text-[#9BB1CA]">·</span>
                    <span>{selectedStudy.patientAge} years</span>
                  </div>
                </div>
              </div>

              {/* Action: Open Study (40px) & More (36px) */}
              <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto relative" ref={moreMenuRef}>
                <button
                  type="button"
                  onClick={() => onOpenStudy(selectedStudy.id)}
                  className="h-[40px] px-4 rounded-[12px] bg-white border border-[#2469D1] text-[#2469D1] text-[13px] font-[600] hover:bg-[#F0F6FE] transition-colors shadow-xs flex items-center gap-2 cursor-pointer"
                >
                  <ExternalLink className="w-4 h-4 text-[#2469D1]" />
                  <span>Open Study</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
                  className="w-9 h-9 rounded-[10px] text-[#7890AE] hover:text-[#10234B] hover:bg-[#F0F5FA] flex items-center justify-center transition-colors cursor-pointer"
                  title="More actions"
                >
                  <MoreVertical className="w-5 h-5" />
                </button>

                {/* More Options Dropdown */}
                {isMoreMenuOpen && (
                  <div className="absolute right-0 top-11 w-56 bg-white rounded-xl shadow-xl border border-[#D8E4F2] p-1.5 z-40 animate-in fade-in zoom-in-95 duration-100">
                    <button
                      onClick={() => {
                        navigator.clipboard?.writeText(selectedStudy.id);
                        showHubToast(`Copied Study ID ${selectedStudy.id} to clipboard.`);
                        setIsMoreMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left text-[12.5px] font-medium text-[#10234B] hover:bg-[#F2F7FD] rounded-lg flex items-center gap-2"
                    >
                      <Copy className="w-4 h-4 text-[#2469D1]" />
                      Copy Study ID
                    </button>
                    <button
                      onClick={() => {
                        showHubToast(`Downloading EDF raw header for ${selectedStudy.id}...`);
                        setIsMoreMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left text-[12.5px] font-medium text-[#10234B] hover:bg-[#F2F7FD] rounded-lg flex items-center gap-2"
                    >
                      <Download className="w-4 h-4 text-[#2469D1]" />
                      Export EDF Header
                    </button>
                    <button
                      onClick={() => {
                        showHubToast(`Refreshed telemetry for study ${selectedStudy.id}`);
                        setIsMoreMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left text-[12.5px] font-medium text-[#10234B] hover:bg-[#F2F7FD] rounded-lg flex items-center gap-2"
                    >
                      <RefreshCw className="w-4 h-4 text-[#2469D1]" />
                      Refresh Study Data
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Horizontal Tabs Navigation (Part B, §3) */}
            <div className="w-full min-h-[46px] p-1 bg-[#F2F6FC] rounded-full border border-[#E2EDF8] flex items-center gap-1 shrink-0 overflow-x-auto no-scrollbar">
              {tabs.map((tab) => {
                const isTabActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 min-w-fit px-3.5 h-[36px] rounded-full flex items-center justify-center text-[12.5px] sm:text-[13px] font-[600] whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                      isTabActive
                        ? 'bg-[#2469D1] text-white shadow-xs'
                        : 'text-[#536A8A] hover:text-[#10234B] hover:bg-white/50'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* ────────────────────────────────────────────────────────
                STUDY TAB CONTENT (Part B)
                ──────────────────────────────────────────────────────── */}

            {/* TAB 1: OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="space-y-4 animate-in fade-in duration-150">
                {/* Row 1: Processing Progress + Recording Metadata */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                  {/* Card 1: Processing Progress */}
                  <div className="bg-[#F8FBFE] border border-[#E1EDF8] rounded-[18px] p-4.5 sm:p-5 shadow-xs flex flex-col justify-between h-full min-w-0 space-y-3.5">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="relative w-12 h-12 min-w-[48px] shrink-0 flex items-center justify-center">
                        <svg className="w-full h-full -rotate-90" viewBox="0 0 60 60">
                          <circle cx="30" cy="30" r="24" stroke="#E5EEF8" strokeWidth="5.5" fill="none" />
                          <circle
                            cx="30"
                            cy="30"
                            r="24"
                            stroke="url(#progressTealGrad)"
                            strokeWidth="5.5"
                            fill="none"
                            strokeLinecap="round"
                            strokeDasharray={2 * Math.PI * 24}
                            strokeDashoffset={
                              2 * Math.PI * 24 * (1 - selectedStudy.progressPercent / 100)
                            }
                          />
                          <defs>
                            <linearGradient id="progressTealGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                              <stop offset="0%" stopColor="#00C5B2" />
                              <stop offset="100%" stopColor="#2469D1" />
                            </linearGradient>
                          </defs>
                        </svg>
                        <span className="absolute inset-0 flex items-center justify-center text-[14px] font-[750] text-[#10234B] tabular-nums">
                          {selectedStudy.progressPercent}%
                        </span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <h4 className="text-[15.5px] font-[750] text-[#10234B] leading-none">
                          Processing
                        </h4>
                        <p className="text-[12px] text-[#536A8A] leading-tight mt-1 truncate" title={selectedStudy.progressStatusText}>
                          {selectedStudy.progressStatusText}
                        </p>
                      </div>
                    </div>

                    <div className="w-full h-2 rounded-full bg-[#E5EEF8] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#00C5B2] to-[#2469D1] transition-all duration-500"
                        style={{ width: `${selectedStudy.progressPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Card 2: Recording Date & Duration */}
                  <div className="bg-[#F8FBFE] border border-[#E1EDF8] rounded-[18px] p-4.5 sm:p-5 shadow-xs flex flex-col justify-between h-full min-w-0 space-y-3">
                    {/* Row 1: Recording Date */}
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 min-w-[36px] rounded-[10px] bg-[#EAF2FC] text-[#2469D1] flex items-center justify-center shrink-0">
                        <Calendar className="w-4.5 h-4.5" />
                      </div>
                      <div className="flex flex-col justify-center min-w-0 flex-1">
                        <span className="text-[11px] font-medium text-[#7890AE] block leading-none">
                          Recording Date
                        </span>
                        <span className="text-[14px] font-[700] text-[#10234B] block leading-tight mt-1 whitespace-nowrap">
                          {selectedStudy.recordingDate}
                        </span>
                      </div>
                    </div>

                    {/* Clean Horizontal Divider */}
                    <div className="w-full h-px bg-[#E2EDF8]" />

                    {/* Row 2: Duration */}
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 min-w-[36px] rounded-[10px] bg-[#F0ECFE] text-[#8560E8] flex items-center justify-center shrink-0">
                        <Clock className="w-4.5 h-4.5" />
                      </div>
                      <div className="flex flex-col justify-center min-w-0 flex-1">
                        <span className="text-[11px] font-medium text-[#7890AE] block leading-none">
                          Duration
                        </span>
                        <span className="text-[14px] font-[700] text-[#10234B] block leading-tight mt-1 whitespace-nowrap">
                          {selectedStudy.duration}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Row 2: Study Information + Study Timeline */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                  {/* Card 3: Study Information */}
                  <div className="bg-[#F8FBFE] border border-[#E1EDF8] rounded-[18px] p-4.5 sm:p-5 flex flex-col justify-between space-y-3.5 shadow-xs h-full min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-[#EAF2FC] text-[#2469D1] flex items-center justify-center shrink-0">
                        <Info className="w-3.5 h-3.5" />
                      </div>
                      <h4 className="text-[15px] font-[750] text-[#10234B]">Study Information</h4>
                    </div>

                    <div className="space-y-2.5 text-[12.5px]">
                      <div className="flex items-start justify-between gap-3">
                        <span className="text-[#536A8A] shrink-0">Indication</span>
                        <span className="font-[650] text-[#10234B] text-right break-words" title={selectedStudy.indication}>
                          {selectedStudy.indication}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#536A8A] shrink-0">Study Type</span>
                        <span className="font-[650] text-[#10234B] text-right truncate">
                          {selectedStudy.studyType}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#536A8A] shrink-0">Channels</span>
                        <span className="font-[650] text-[#10234B] text-right truncate">
                          {selectedStudy.channels}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#536A8A] shrink-0">Sampling Rate</span>
                        <span className="font-[650] text-[#10234B] text-right truncate">
                          {selectedStudy.samplingRate}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Card 4: Study Timeline */}
                  <div className="bg-[#F8FBFE] border border-[#E1EDF8] rounded-[18px] p-4.5 sm:p-5 flex flex-col justify-between space-y-3 shadow-xs h-full min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="w-6 h-6 rounded-full bg-[#EAF2FC] text-[#2469D1] flex items-center justify-center">
                        <Activity className="w-3.5 h-3.5" />
                      </div>
                      <h4 className="text-[15px] font-[750] text-[#10234B]">Study Timeline</h4>
                    </div>

                    <div className="space-y-3 pt-1">
                      {selectedStudy.timeline.map((item, idx) => {
                        const isLast = idx === selectedStudy.timeline.length - 1;
                        return (
                          <div key={idx} className="flex items-start gap-3 relative">
                            {!isLast && (
                              <div className="absolute left-[11px] top-6 w-[2px] h-6 bg-[#D8E4F2] -translate-x-1/2" />
                            )}
                            {item.state === 'completed' ? (
                              <div className="w-[22px] h-[22px] rounded-full bg-[#16834B] text-white flex items-center justify-center shrink-0 z-10 shadow-xs">
                                <Check className="w-3 h-3 stroke-[2.5]" />
                              </div>
                            ) : item.state === 'current' ? (
                              <div className="w-[22px] h-[22px] rounded-full bg-[#2469D1] text-white flex items-center justify-center shrink-0 z-10 shadow-xs ring-4 ring-[#2469D1]/20">
                                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                              </div>
                            ) : (
                              <div className="w-[22px] h-[22px] rounded-full bg-white border-2 border-[#CBD5E1] flex items-center justify-center shrink-0 z-10" />
                            )}

                            <div className="min-w-0">
                              <span
                                className={`text-[13px] font-[700] block leading-tight ${
                                  item.state === 'pending' ? 'text-[#7B92AF]' : 'text-[#10234B]'
                                }`}
                              >
                                {item.title}
                              </span>
                              <span className="text-[11.5px] text-[#6B82A0] block mt-0.5">
                                {item.timestamp}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: EEG VIEWER (Part B, §5) */}
            {activeTab === 'eeg-viewer' && (
              <EEGViewerTab
                study={selectedStudy}
                onOpenFullViewer={() => onOpenStudy(selectedStudy.id)}
                showToast={showHubToast}
              />
            )}

            {/* TAB 3: AI ANALYSIS (Part B, §6) */}
            {activeTab === 'ai-analysis' && (
              <AIAnalysisTab study={selectedStudy} showToast={showHubToast} />
            )}

            {/* TAB 4: EVENTS (Part B, §7) */}
            {activeTab === 'events' && (
              <EventsTab
                study={selectedStudy}
                events={currentStudyEvents}
                onUpdateStatus={handleUpdateEventStatus}
                onJumpToViewer={() => setActiveTab('eeg-viewer')}
                showToast={showHubToast}
              />
            )}

            {/* TAB 5: REPORT (Part B, §8) */}
            {activeTab === 'report' && (
              <ReportTab study={selectedStudy} showToast={showHubToast} />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

/* ───────────────────────────────────────────────────────────────────
   SUBCOMPONENT: EEG VIEWER TAB (§5)
   Dedicated EEG visualization workspace with toolbar, waveform area,
   and playback timeline.
   ─────────────────────────────────────────────────────────────────── */
interface EEGViewerTabProps {
  study: StudyHubItem;
  onOpenFullViewer: () => void;
  showToast: (msg: string) => void;
}

const EEGViewerTab: React.FC<EEGViewerTabProps> = ({
  study,
  onOpenFullViewer,
  showToast,
}) => {
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackSeconds, setPlaybackSeconds] = useState(252.0); // 04:12
  const [montage, setMontage] = useState<'bipolar' | 'average' | 'transverse'>('bipolar');
  const [timebase, setTimebase] = useState<'10s' | '15s' | '30s'>('10s');
  const [zoomLevel, setZoomLevel] = useState(1);

  // Simulated EEG trace animation
  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setPlaybackSeconds((prev) => (prev >= 1800 ? 0 : prev + 0.2));
    }, 200);
    return () => clearInterval(interval);
  }, [isPlaying]);

  const formatTimestamp = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    const ms = Math.floor((sec % 1) * 10);
    return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}.${ms}`;
  };

  const channelList = [
    { name: 'Fp1 - F7', color: '#2469D1', amplitude: 1.1 },
    { name: 'F7 - T3', color: '#2469D1', amplitude: 1.3 },
    { name: 'T3 - T5', color: '#8560E8', amplitude: 2.2, isSpikeFocus: true },
    { name: 'T5 - O1', color: '#2469D1', amplitude: 0.9 },
    { name: 'Fp2 - F8', color: '#16A36A', amplitude: 1.0 },
    { name: 'F8 - T4', color: '#16A36A', amplitude: 1.15 },
    { name: 'T4 - T6', color: '#16A36A', amplitude: 1.0 },
    { name: 'T6 - O2', color: '#16A36A', amplitude: 0.85 },
    { name: 'Fz - Cz', color: '#4B6B94', amplitude: 0.9 },
    { name: 'Cz - Pz', color: '#4B6B94', amplitude: 0.95 },
  ];

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* A. Viewer Toolbar */}
      <div className="p-3 bg-[#F8FBFE] border border-[#E1EDF8] rounded-[16px] flex flex-wrap items-center justify-between gap-3 text-[12px]">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#10234B]">{study.id}</span>
          <span className="text-[#7890AE]">·</span>
          <span className="text-[#536A8A] font-medium">{study.patientName}</span>
          <span className="px-2 py-0.5 rounded-full bg-[#EAF2FC] text-[#2469D1] font-semibold text-[11px]">
            {study.channels}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={montage}
            onChange={(e) => {
              setMontage(e.target.value as any);
              showToast(`Montage changed to ${e.target.value}`);
            }}
            className="h-8 px-2.5 bg-white border border-[#D8E5F5] rounded-lg text-[#10234B] font-medium"
          >
            <option value="bipolar">Longitudinal Bipolar (Banana)</option>
            <option value="average">Common Average Reference</option>
            <option value="transverse">Transverse Bipolar</option>
          </select>

          <select
            value={timebase}
            onChange={(e) => setTimebase(e.target.value as any)}
            className="h-8 px-2 bg-white border border-[#D8E5F5] rounded-lg text-[#10234B] font-medium"
          >
            <option value="10s">10s Epoch</option>
            <option value="15s">15s Epoch</option>
            <option value="30s">30s Epoch</option>
          </select>

          <div className="flex items-center bg-white border border-[#D8E5F5] rounded-lg p-0.5">
            <button
              onClick={() => setZoomLevel((z) => Math.min(2, z + 0.2))}
              className="p-1 text-[#536A8A] hover:text-[#10234B] rounded"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setZoomLevel(1)}
              className="px-1 text-[11px] font-semibold text-[#536A8A]"
              title="Reset Zoom"
            >
              1x
            </button>
            <button
              onClick={() => setZoomLevel((z) => Math.max(0.6, z - 0.2))}
              className="p-1 text-[#536A8A] hover:text-[#10234B] rounded"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={onOpenFullViewer}
            className="h-8 px-2.5 bg-white border border-[#2469D1] text-[#2469D1] font-semibold rounded-lg flex items-center gap-1.5 hover:bg-[#F0F6FE]"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Full Modal</span>
          </button>
        </div>
      </div>

      {/* B. EEG Waveform Area */}
      <div className="bg-[#FFFFFF] border border-[#E1EDF8] rounded-[16px] p-4 overflow-hidden relative shadow-xs">
        {/* Time Calibration Grid Overlay */}
        <div className="absolute inset-0 pointer-events-none grid grid-cols-10 divide-x divide-[#F0F5FA]/80 pl-[90px]" />

        <div className="space-y-2 relative z-10">
          {channelList.map((ch, idx) => {
            const width = 600;
            const step = 6;
            const pointsCount = Math.floor(width / step);
            let d = `M 0 16`;
            for (let i = 1; i <= pointsCount; i++) {
              const x = i * step;
              const phase = (x / 25) + playbackSeconds * 2.5 + idx;
              let val = Math.sin(phase) * 5 * ch.amplitude + Math.sin(phase * 2.1) * 2;
              if (ch.isSpikeFocus && x > 240 && x < 360) {
                const sp = (x - 240) / 120;
                val += Math.sin(sp * Math.PI * 4) * 12 * Math.sin(sp * Math.PI);
              }
              const y = 16 + val * zoomLevel;
              d += ` L ${x} ${y.toFixed(1)}`;
            }

            return (
              <div key={ch.name} className="flex items-center gap-3 h-8 border-b border-[#F4F8FD]">
                <span className="w-20 text-[11px] font-mono font-semibold text-[#536A8A] shrink-0">
                  {ch.name}
                </span>
                <div className="flex-1 h-full flex items-center overflow-hidden">
                  <svg className="w-full h-8" viewBox="0 0 600 32" preserveAspectRatio="none">
                    <path
                      d={d}
                      fill="none"
                      stroke={ch.color}
                      strokeWidth={ch.isSpikeFocus ? '1.8' : '1.2'}
                    />
                  </svg>
                </div>
                {ch.isSpikeFocus && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F0ECFE] text-[#8560E8] shrink-0">
                    Spike Focus
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* C. Playback Controls & Timeline Scrubber */}
      <div className="p-3 bg-[#F8FBFE] border border-[#E1EDF8] rounded-[16px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4 text-[12px]">
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="w-8 h-8 rounded-full bg-[#2469D1] text-white flex items-center justify-center hover:bg-[#1a55ab] transition-colors"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>
          <button
            onClick={() => setPlaybackSeconds(0)}
            className="p-1.5 rounded-lg text-[#536A8A] hover:bg-white"
            title="Rewind to start"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <span className="font-mono font-bold text-[#10234B] text-[13px] tabular-nums">
            {formatTimestamp(playbackSeconds)} / 30:00.0
          </span>
        </div>

        {/* Interactive Scrubber */}
        <div className="flex-1 flex items-center gap-2">
          <input
            type="range"
            min="0"
            max="1800"
            step="1"
            value={playbackSeconds}
            onChange={(e) => setPlaybackSeconds(Number(e.target.value))}
            className="w-full h-1.5 bg-[#DCE7F6] rounded-lg appearance-none cursor-pointer accent-[#2469D1]"
          />
        </div>

        <span className="text-[11px] text-[#7890AE] font-medium hidden sm:inline">
          Calibrated ACNS 10–20 Montage · 512 Hz
        </span>
      </div>
    </div>
  );
};

/* ───────────────────────────────────────────────────────────────────
   SUBCOMPONENT: AI ANALYSIS TAB (§6)
   Detailed inference telemetry, spike transient likelihoods, and
   clinician verification controls.
   ─────────────────────────────────────────────────────────────────── */
interface AIAnalysisTabProps {
  study: StudyHubItem;
  showToast: (msg: string) => void;
}

const AIAnalysisTab: React.FC<AIAnalysisTabProps> = ({ study, showToast }) => {
  const [isVerified, setIsVerified] = useState(false);
  const realRes = study.analysisResponse;

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* Model Information Banner */}
      <div className="p-4 bg-[#F8FBFE] border border-[#E1EDF8] rounded-[18px] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EAF2FC] text-[#2469D1] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-[14px] font-[700] text-[#10234B]">
              {realRes ? 'NeuroVision 11-Feature HybridModel Baseline Engine' : 'NeuroVision Encephalon-v4.2 Analysis Engine'}
            </h4>
            <p className="text-[12px] text-[#7890AE]">
              {realRes ? `Analysis ID: ${realRes.analysis_id} · Track-3 Governed Inference` : 'Deep Convolutional Transformer Ensemble · ACNS 10–20 Standard'}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E5F7EE] text-[#16834B] text-[11.5px] font-[600] shrink-0 self-start sm:self-auto">
          <span className="w-1.5 h-1.5 rounded-full bg-[#16A05D]" />
          {realRes ? 'Real Inference Complete' : 'Inference Engine Ready'}
        </span>
      </div>

      {/* AI Findings Summary Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="p-4 bg-white border border-[#E1EDF8] rounded-[16px] shadow-xs">
          <span className="text-[11.5px] text-[#7890AE] font-medium block">
            {realRes ? 'Seizure Probability' : 'Spike Transient Probability'}
          </span>
          <span className="text-[24px] font-[750] text-[#10234B] block mt-1 tabular-nums">
            {realRes ? `${realRes.risk.probability.toFixed(1)}%` : (study.status === 'Active' ? '76.4%' : '88.9%')}
          </span>
          <span className="text-[11px] font-semibold text-[#B66A00] block mt-1">
            {realRes ? `Risk Tier: ${realRes.risk.tier}` : 'Focal discharge cluster detected'}
          </span>
        </div>

        <div className="p-4 bg-white border border-[#E1EDF8] rounded-[16px] shadow-xs">
          <span className="text-[11.5px] text-[#7890AE] font-medium block">
            {realRes ? 'Model Confidence' : 'Primary Anatomic Focus'}
          </span>
          <span className="text-[20px] font-[750] text-[#10234B] block mt-1">
            {realRes ? `${realRes.risk.model_confidence.toFixed(1)}%` : 'Left Temporal'}
          </span>
          <span className="text-[11px] font-semibold text-[#2469D1] block mt-1">
            {realRes ? (realRes.brain_intelligence?.localization ? `Focus: ${realRes.brain_intelligence.localization.dominant_zone} (${realRes.brain_intelligence.localization.dominant_lead})` : 'Calibrated Model Output') : 'Maximal electrodes: T3 - T5'}
          </span>
        </div>

        <div className="p-4 bg-white border border-[#E1EDF8] rounded-[16px] shadow-xs">
          <span className="text-[11.5px] text-[#7890AE] font-medium block">
            {realRes ? 'Signal Stability / Latency' : 'Background Alpha Symmetry'}
          </span>
          <span className="text-[24px] font-[750] text-[#10234B] block mt-1 tabular-nums">
            {realRes ? `${realRes.risk.prediction_stability.toFixed(1)}% / ${realRes.risk.analysis_latency_seconds}s` : '94.2%'}
          </span>
          <span className="text-[11px] font-semibold text-[#16834B] block mt-1">
            {realRes ? 'Physiologic Baseline Verified' : 'Physiologic baseline intact'}
          </span>
        </div>
      </div>

      {/* Real Findings Narrative Box */}
      {realRes && (
        <div className="p-5 bg-white border border-[#E1EDF8] rounded-[18px] shadow-xs space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#2469D1]" />
            <h4 className="text-[15px] font-[700] text-[#10234B]">Clinical Diagnostic Findings</h4>
          </div>
          <p className="text-[13px] text-[#334D6E] leading-relaxed">
            {realRes.clinical_narrative?.text || realRes.risk.key_finding}
          </p>
          {realRes.risk.secondary_findings && realRes.risk.secondary_findings.length > 0 && (
            <ul className="list-disc pl-5 text-[12px] text-[#536A8A] space-y-1">
              {realRes.risk.secondary_findings.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Analysis Details & Processing Stages */}
      <div className="p-5 bg-white border border-[#E1EDF8] rounded-[18px] shadow-xs space-y-4">
        <h4 className="text-[15px] font-[700] text-[#10234B]">Automated Pipeline Verification</h4>
        <div className="space-y-2.5 text-[12.5px]">
          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[#F8FBFE] rounded-xl border border-[#E8F1FA]">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-[#16834B]" />
              <span className="font-semibold text-[#10234B]">MNE EDF Signal Canonicalization (10-20 System)</span>
            </div>
            <span className="text-[#16834B] font-semibold text-[11.5px]">Complete</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[#F8FBFE] rounded-xl border border-[#E8F1FA]">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[#16834B] shrink-0" />
              <span className="font-semibold text-[#10234B]">Welch Power Spectral Decomposition</span>
            </div>
            <span className="text-[#16834B] font-semibold text-[11.5px] whitespace-nowrap">Complete</span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-[#F8FBFE] rounded-xl border border-[#E8F1FA]">
            <div className="flex items-center gap-2.5 min-w-0">
              <Activity className="w-4 h-4 text-[#2469D1] shrink-0" />
              <span className="font-semibold text-[#10234B]">11-Feature Hybrid Model Inference Engine</span>
            </div>
            <span className="text-[#16834B] font-semibold text-[11.5px] whitespace-nowrap">
              {realRes ? '100% Complete' : (study.status === 'Active' ? '76% Complete' : '100% Complete')}
            </span>
          </div>
        </div>

        {/* Verification Action Bar */}
        <div className="pt-3 border-t border-[#EAF1F8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#B66A00] shrink-0" />
            <span className="text-[12px] text-[#536A8A]">
              AI findings are assistive decision-support and require attending physician review.
            </span>
          </div>

          <button
            onClick={() => {
              setIsVerified(!isVerified);
              showToast(
                isVerified
                  ? 'Revoked AI attestation.'
                  : 'AI analysis findings attested by Dr. Arjun Mehta.'
              );
            }}
            className={`px-4 py-2 rounded-xl text-[12.5px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shrink-0 ${
              isVerified
                ? 'bg-[#E5F7EE] text-[#16834B] border border-[#BCEBD2]'
                : 'bg-[#2469D1] text-white hover:bg-[#1a55ab]'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>{isVerified ? 'Attested by Dr. Mehta' : 'Attest AI Findings'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

/* ───────────────────────────────────────────────────────────────────
   SUBCOMPONENT: EVENTS TAB (§7)
   Event review workspace with accept/reject buttons and annotations.
   ─────────────────────────────────────────────────────────────────── */
interface EventsTabProps {
  study: StudyHubItem;
  events: EEGEvent[];
  onUpdateStatus: (
    eventId: string,
    status: 'Pending Review' | 'Accepted' | 'Rejected'
  ) => void;
  onJumpToViewer: () => void;
  showToast: (msg: string) => void;
}

const EventsTab: React.FC<EventsTabProps> = ({
  study,
  events,
  onUpdateStatus,
  onJumpToViewer,
  showToast,
}) => {
  const [filterState, setFilterState] = useState<'all' | 'Accepted' | 'Pending Review' | 'Rejected'>('all');

  const filteredEvents = useMemo(() => {
    if (filterState === 'all') return events;
    return events.filter((e) => e.status === filterState);
  }, [events, filterState]);

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* Event Metrics Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-[#F8FBFE] border border-[#E1EDF8] rounded-[16px]">
        <div className="flex items-center gap-3">
          <span className="text-[13px] font-[700] text-[#10234B]">
            {events.length} Clinical Events Detected
          </span>
          <span className="text-[#7890AE]">·</span>
          <span className="text-[12px] text-[#536A8A]">
            {events.filter((e) => e.status === 'Accepted').length} Accepted,{' '}
            {events.filter((e) => e.status === 'Pending Review').length} Pending
          </span>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 text-[11.5px]">
          {(['all', 'Accepted', 'Pending Review', 'Rejected'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setFilterState(st)}
              className={`px-2.5 py-1 rounded-full font-semibold transition-colors cursor-pointer ${
                filterState === st
                  ? 'bg-[#2469D1] text-white'
                  : 'bg-white border border-[#D8E5F5] text-[#536A8A] hover:bg-[#EEF5FD]'
              }`}
            >
              {st === 'all' ? 'All' : st}
            </button>
          ))}
        </div>
      </div>

      {/* Events List */}
      <div className="space-y-2.5">
        {filteredEvents.map((ev) => (
          <div
            key={ev.id}
            className="p-4 bg-white border border-[#E1EDF8] rounded-[16px] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-[13px] font-[700] text-[#2469D1] bg-[#EAF2FC] px-2 py-0.5 rounded-md">
                  {ev.timestamp}
                </span>
                <span className="font-[700] text-[13.5px] text-[#10234B]">{ev.type}</span>
                <span
                  className={`text-[11px] font-[600] px-2 py-0.5 rounded-full ${
                    ev.status === 'Accepted'
                      ? 'bg-[#E5F7EE] text-[#16834B]'
                      : ev.status === 'Rejected'
                      ? 'bg-[#FDF2F2] text-[#D32F2F]'
                      : 'bg-[#FFF0D9] text-[#B66A00]'
                  }`}
                >
                  {ev.status}
                </span>
              </div>
              <p className="text-[12px] text-[#536A8A]">
                Channels: <strong className="text-[#10234B]">{ev.channels}</strong> · Duration: {ev.duration} · Amplitude: {ev.amplitude}
              </p>
              {ev.notes && <p className="text-[11.5px] text-[#7890AE] italic">"{ev.notes}"</p>}
            </div>

            {/* Event Actions */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={onJumpToViewer}
                className="px-2.5 py-1.5 rounded-lg border border-[#D8E5F5] text-[#2469D1] text-[12px] font-semibold hover:bg-[#F0F6FE] flex items-center gap-1 cursor-pointer"
              >
                <Activity className="w-3.5 h-3.5" />
                <span>Jump to Trace</span>
              </button>

              <button
                onClick={() => onUpdateStatus(ev.id, 'Accepted')}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                  ev.status === 'Accepted'
                    ? 'bg-[#16834B] text-white'
                    : 'bg-[#E5F7EE] text-[#16834B] hover:bg-[#c9f1dc]'
                }`}
              >
                Accept
              </button>

              <button
                onClick={() => onUpdateStatus(ev.id, 'Rejected')}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                  ev.status === 'Rejected'
                    ? 'bg-[#D32F2F] text-white'
                    : 'bg-[#FDF2F2] text-[#D32F2F] hover:bg-[#fbd3d3]'
                }`}
              >
                Reject
              </button>
            </div>
          </div>
        ))}

        {filteredEvents.length === 0 && (
          <div className="py-10 text-center text-[#7890AE] bg-[#F8FBFE] rounded-2xl border border-[#E1EDF8]">
            <p className="text-[13px] font-medium">No event records found in this view.</p>
          </div>
        )}
      </div>
    </div>
  );
};

/* ───────────────────────────────────────────────────────────────────
   SUBCOMPONENT: REPORT TAB (§8)
   Clinical report workspace with draft / approved workflow and sign-off.
   ─────────────────────────────────────────────────────────────────── */
interface ReportTabProps {
  study: StudyHubItem;
  showToast: (msg: string) => void;
}

const ReportTab: React.FC<ReportTabProps> = ({ study, showToast }) => {
  const [reportState, setReportState] = useState<'Draft' | 'Approved'>('Draft');
  const realRes = study.analysisResponse;
  const defaultImpression = realRes
    ? (realRes.clinical_narrative?.text || realRes.risk.key_finding)
    : 'Abnormal digital routine EEG recording due to intermittent left temporal sharp-and-slow wave discharges (maximal at T3-T5 electrodes), consistent with a potential epileptogenic focus. Clinical correlation with observed seizure semiology is advised.';
  const [impressionText, setImpressionText] = useState(defaultImpression);

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* Report Lifecycle Status Banner */}
      <div className="p-4 bg-[#F8FBFE] border border-[#E1EDF8] rounded-[18px] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EAF2FC] text-[#2469D1] flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-[14px] font-[700] text-[#10234B]">
              Clinical EEG Diagnostic Consultation Report
            </h4>
            <p className="text-[12px] text-[#7890AE]">
              Attending: Dr. Arjun Mehta, Neurologist · ACNS Standard Form
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-[600] shrink-0 self-start sm:self-auto ${
            reportState === 'Approved'
              ? 'bg-[#E5F7EE] text-[#16834B]'
              : 'bg-[#FFF0D9] text-[#B66A00]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              reportState === 'Approved' ? 'bg-[#16A05D]' : 'bg-[#E49A19]'
            }`}
          />
          {reportState === 'Approved' ? 'Clinician Approved & Signed' : 'Draft In Review'}
        </span>
      </div>

      {/* Patient & Study Demographics */}
      <div className="p-4 bg-white border border-[#E1EDF8] rounded-[16px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12px]">
        <div>
          <span className="text-[#7890AE] block">Patient Name</span>
          <span className="font-[700] text-[#10234B]">{study.patientName}</span>
        </div>
        <div>
          <span className="text-[#7890AE] block">MRN / Patient ID</span>
          <span className="font-[700] text-[#10234B]">{study.patientId}</span>
        </div>
        <div>
          <span className="text-[#7890AE] block">Recording Date</span>
          <span className="font-[700] text-[#10234B]">{study.recordingDate}</span>
        </div>
        <div>
          <span className="text-[#7890AE] block">Study Type</span>
          <span className="font-[700] text-[#10234B]">{study.studyType}</span>
        </div>
      </div>

      {/* AI Pre-Draft Finding (Identified) */}
      <div className="p-4 bg-[#F2F7FE] border border-[#CDE1F8] rounded-[16px] space-y-1.5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#2469D1]" />
          <span className="text-[12px] font-[700] text-[#2469D1] uppercase tracking-wide">
            {realRes ? 'AI Copilot Real Model Findings (Governed Inference)' : 'AI Copilot Synthesized Findings (Automated)'}
          </span>
        </div>
        <p className="text-[12.5px] text-[#334D6E] leading-relaxed">
          {realRes
            ? `Analysis ID: ${realRes.analysis_id} · Probability: ${realRes.risk.probability.toFixed(1)}% (${realRes.risk.tier}) · Confidence: ${realRes.risk.model_confidence.toFixed(1)}% · ${realRes.clinical_narrative?.text || realRes.risk.key_finding}`
            : 'Automated spike analysis indicates abnormal left temporal transients maximal at T3-T5 during awake resting state. Background rhythm demonstrates symmetric posterior alpha at 9.5 Hz without generalized slowing.'}
        </p>
      </div>

      {/* Attending Neurologist Interpretation */}
      <div className="p-4 bg-white border border-[#E1EDF8] rounded-[16px] space-y-2 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-[13px] font-[700] text-[#10234B]">
            Attending Neurologist Diagnostic Impression
          </label>
          <span className="text-[11px] text-[#7890AE] whitespace-nowrap">Dr. Arjun Mehta, MD</span>
        </div>
        <textarea
          rows={3}
          value={impressionText}
          onChange={(e) => setImpressionText(e.target.value)}
          disabled={reportState === 'Approved'}
          className="w-full p-3 bg-[#F8FBFE] border border-[#D8E5F5] rounded-xl text-[12.5px] text-[#10234B] leading-relaxed focus:outline-none focus:border-[#2469D1] disabled:opacity-75"
        />
      </div>

      {/* Report Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              showToast('Draft clinical report saved successfully.');
            }}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#D8E5F5] text-[#536A8A] text-[12.5px] font-semibold hover:text-[#10234B] cursor-pointer"
          >
            Save Draft
          </button>
          <button
            onClick={() => {
              showToast('Generating official clinical PDF report...');
              window.print?.();
            }}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#D8E5F5] text-[#536A8A] text-[12.5px] font-semibold hover:text-[#10234B] flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Print / PDF</span>
          </button>
        </div>

        <button
          onClick={() => {
            if (reportState === 'Approved') {
              setReportState('Draft');
              showToast('Reopened report for edits.');
            } else {
              setReportState('Approved');
              showToast(
                `Report for study ${study.id} officially signed and approved by Dr. Arjun Mehta.`
              );
            }
          }}
          className={`px-5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2 transition-colors cursor-pointer shadow-xs ${
            reportState === 'Approved'
              ? 'bg-[#E5F7EE] text-[#16834B] border border-[#BCEBD2]'
              : 'bg-[#2469D1] text-white hover:bg-[#1a55ab]'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{reportState === 'Approved' ? 'Signed by Dr. Mehta' : 'Sign & Approve Report'}</span>
        </button>
      </div>
    </div>
  );
};
