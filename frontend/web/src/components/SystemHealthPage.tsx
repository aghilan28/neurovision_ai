/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  CheckCircle2,
  Server,
  Zap,
  UsersRound,
  Settings,
  Monitor,
  BrainCircuit,
  Activity,
  Database,
  Folder,
  BarChart3,
  RefreshCw,
} from 'lucide-react';
import {
  SYSTEM_SERVICES_LIST,
  SYSTEM_KPIS,
  SYSTEM_UTILIZATION_DATA,
  SystemServiceStatus,
} from '../data/mockSystemHealth';

interface SystemHealthPageProps {
  onNavigate?: (navId: any) => void;
  showToast?: (message: string) => void;
}

export const SystemHealthPage: React.FC<SystemHealthPageProps> = ({
  onNavigate,
  showToast: parentShowToast,
}) => {
  const [services, setServices] = useState<SystemServiceStatus[]>(SYSTEM_SERVICES_LIST);
  const [selectedService, setSelectedService] = useState<SystemServiceStatus | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastRefreshedTime, setLastRefreshedTime] = useState('Just now');

  const showToast = (msg: string) => {
    if (parentShowToast) {
      parentShowToast(msg);
    }
  };

  const handleRefreshMetrics = () => {
    setIsRefreshing(true);
    setTimeout(() => {
      setIsRefreshing(false);
      setLastRefreshedTime('Just now');
      showToast('System health telemetry refreshed · All 5 services verified');
    }, 600);
  };

  // ─────────────────────────────────────────────────────────────────────────────
  // SVG Calculations for Semicircular Gauge (System Performance: 92%)
  // Arc spans 180 degrees (from 180° to 0° across the top)
  // Radius: 84px, Stroke: 16px, Center: (120, 108) inside 240x148 viewBox
  // ─────────────────────────────────────────────────────────────────────────────
  const gaugeRadius = 84;
  const gaugeCircumference = Math.PI * gaugeRadius;
  const gaugePercent = SYSTEM_UTILIZATION_DATA.overall / 100;
  const gaugeOffset = gaugeCircumference * (1 - gaugePercent);

  return (
    <div className="flex-1 flex flex-col min-w-0 bg-[#EEF5FD] select-none">
      {/* ─────────────────────────────────────────────────────────────────────────
          PART 5: SYSTEM HEALTH HERO BANNER
          Exact reference geometry: dark navy-to-blue gradient, cyan vertical accent,
          glowing cyan ECG waveform & ambient luminous ribbon on the right.
          ───────────────────────────────────────────────────────────────────────── */}
      <section className="relative w-full overflow-hidden bg-gradient-to-r from-[#062352] via-[#08458F] to-[#052A63] text-white shrink-0 min-h-[195px] px-4 sm:px-6 lg:px-8 pt-8 pb-10 flex items-center">
        {/* Background ambient radial lights */}
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -left-20 -top-20 w-96 h-96 bg-[#0878F9]/20 rounded-full blur-3xl" />
          <div className="absolute right-1/4 top-1/2 -translate-y-1/2 w-80 h-80 bg-[#00D2FF]/15 rounded-full blur-3xl" />
        </div>

        {/* Banner Content Container */}
        <div className="max-w-[1560px] mx-auto w-full relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          {/* Left Side: Administration Kicker, Cyan Accent + System Health, Subtitle */}
          <div className="flex flex-col max-w-[680px]">
            {/* Uppercase Section Label */}
            <span className="text-[13px] font-[750] tracking-[0.14em] uppercase text-[#E2ECF8] mb-2 select-none">
              ADMINISTRATION
            </span>

            {/* Main Title Row with Cyan Vertical Accent */}
            <div className="flex items-center gap-3.5 mb-2">
              <div className="w-[5px] h-[38px] sm:h-[48px] lg:h-[54px] bg-[#22D3EE] rounded-full shadow-[0_0_16px_#22D3EE] shrink-0" />
              <h1 className="text-[32px] sm:text-[42px] lg:text-[48px] font-[800] text-white tracking-tight leading-none m-0">
                System Health
              </h1>
            </div>

            {/* Subtitle */}
            <p className="text-[14.5px] sm:text-[16px] text-[#D4E4FA] font-[450] leading-normal m-0 max-w-[620px]">
              Real-time system status, service availability, and operational readiness.
            </p>
          </div>

          {/* Right Side: Ethereal Luminous ECG Artwork & Flowing Blue Ribbon Wave */}
          <div className="relative shrink-0 w-full lg:w-[480px] h-[96px] sm:h-[120px] lg:h-[140px] flex items-center justify-end pointer-events-none">
            <svg
              className="w-full h-full overflow-visible"
              viewBox="0 0 480 140"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                {/* Glowing cyan gradient for heartbeat line */}
                <linearGradient id="ecgGlow" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0878F9" stopOpacity="0.4" />
                  <stop offset="40%" stopColor="#22D3EE" stopOpacity="1" />
                  <stop offset="70%" stopColor="#38BDF8" stopOpacity="1" />
                  <stop offset="100%" stopColor="#0878F9" stopOpacity="0.3" />
                </linearGradient>

                {/* Soft ambient wave gradient */}
                <linearGradient id="silkWave" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0878F9" stopOpacity="0.1" />
                  <stop offset="50%" stopColor="#22D3EE" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="#0878F9" stopOpacity="0.8" />
                </linearGradient>

                {/* Circular glow filter */}
                <filter id="neonGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="3" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>

              {/* Luminous flowing silk wave traversing from right to left */}
              <path
                d="M -40 135 C 100 125, 180 110, 260 85 C 330 60, 390 40, 480 90"
                stroke="url(#silkWave)"
                strokeWidth="2.5"
                fill="none"
                opacity="0.85"
              />
              <path
                d="M 60 140 C 180 130, 270 100, 360 65 C 410 45, 450 65, 490 100"
                stroke="url(#silkWave)"
                strokeWidth="1.2"
                fill="none"
                opacity="0.5"
              />

              {/* Circular Neon Halo Ring behind waveform */}
              <circle
                cx="395"
                cy="70"
                r="64"
                stroke="#22D3EE"
                strokeWidth="1.8"
                strokeOpacity="0.55"
                fill="none"
                filter="url(#neonGlow)"
              />
              <circle
                cx="395"
                cy="70"
                r="64"
                stroke="#0878F9"
                strokeWidth="1"
                strokeOpacity="0.3"
                fill="none"
              />

              {/* Cyan ECG Pulse Waveform passing through the glowing ring */}
              <path
                d="M 270 70 L 335 70 L 342 66 L 348 76 L 360 70 L 372 70 L 382 25 L 392 110 L 400 60 L 406 74 L 412 68 L 418 70 L 475 70"
                stroke="url(#ecgGlow)"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
                filter="url(#neonGlow)"
              />

              {/* Glowing ECG Node Marker on recovery wave */}
              <circle
                cx="400"
                cy="60"
                r="3.5"
                fill="#FFFFFF"
                stroke="#22D3EE"
                strokeWidth="2.5"
                filter="url(#neonGlow)"
              />
            </svg>
          </div>
        </div>
      </section>

      {/* ─────────────────────────────────────────────────────────────────────────
          PART 6: MAIN DASHBOARD CONTENT SURFACE
          Pale blue background (#EEF5FD), rounded-t-[34px], holding the 4 KPI cards
          and the 3-column operational monitoring panels.
          ───────────────────────────────────────────────────────────────────────── */}
      <div className="relative z-20 -mt-3 flex-1 flex flex-col bg-[#EEF5FD] rounded-t-[34px] px-4 sm:px-6 lg:px-8 pt-6 pb-12 w-full">
        <div className="max-w-[1560px] w-full mx-auto space-y-6 flex-1 flex flex-col">
        {/* ═══════════════════════════════════════════════════════════════════════
            PART 7: FOUR KPI CARDS (Single Balanced Horizontal Row)
            Layout: [ ICON ] [ VALUE / TITLE ] [ SPARKLINE ]
            Zero collision, exact 113px height, pure white cards with soft shadow.
            ═══════════════════════════════════════════════════════════════════════ */}
        <div className="system-kpi-grid w-full">
          {/* KPI 1: All Systems Operational */}
          <div className="bg-white rounded-[22px] border border-[#DCE9FA] shadow-[0_4px_18px_rgba(16,42,86,0.04)] min-h-[112px] h-full px-4 sm:px-5 py-4 flex items-center gap-3.5 min-w-0 transition-transform hover:-translate-y-0.5 duration-150">
            {/* Green checkmark in circular mint glow container */}
            <div className="w-[48px] h-[48px] sm:w-[50px] sm:h-[50px] rounded-full bg-[#E0F8EC] border border-[#C6F2DC] text-[#0BA65C] flex items-center justify-center shrink-0 shadow-2xs">
              <CheckCircle2 className="w-[24px] h-[24px] stroke-[2.4]" />
            </div>

            <div className="flex flex-col justify-center flex-1 min-w-0">
              <span className="text-[15px] sm:text-[15.5px] font-[750] text-[#102653] leading-snug truncate">
                All Systems Operational
              </span>
              <span className="text-[12px] sm:text-[12.5px] font-[500] text-[#5879A9] mt-1 whitespace-nowrap truncate">
                System status
              </span>
            </div>
          </div>

          {/* KPI 2: Uptime (30 days) — 99.9% */}
          <div className="bg-white rounded-[22px] border border-[#DCE9FA] shadow-[0_4px_18px_rgba(16,42,86,0.04)] min-h-[112px] h-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 min-w-0 transition-transform hover:-translate-y-0.5 duration-150">
            <div className="flex items-center gap-3.5 flex-1 min-w-0">
              {/* Blue server-stack symbol in circular pale blue background */}
              <div className="w-[48px] h-[48px] sm:w-[50px] sm:h-[50px] rounded-full bg-[#E5F2FF] border border-[#D0E6FD] text-[#0878F9] flex items-center justify-center shrink-0 shadow-2xs">
                <Server className="w-[23px] h-[23px] stroke-[2.2]" />
              </div>

              <div className="flex flex-col justify-center min-w-0 flex-1">
                <span className="text-[24px] sm:text-[26px] xl:text-[28px] font-[800] text-[#102653] leading-none tabular-nums whitespace-nowrap">
                  99.9%
                </span>
                <span className="text-[12px] sm:text-[12.5px] font-[500] text-[#5879A9] mt-1.5 whitespace-nowrap truncate">
                  Uptime (30 days)
                </span>
              </div>
            </div>

            {/* Clean enlarged green upward trend graph */}
            <div className="kpi-sparkline-box">
              <svg viewBox="0 0 156 58" fill="none" className="w-full h-full overflow-hidden">
                <defs>
                  <linearGradient id="uptimeSparkGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#10B981" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#10B981" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <line x1="8" y1="48" x2="146" y2="48" stroke="#EAF2FA" strokeWidth="1.2" strokeDasharray="3 3" />
                <path
                  d="M 8 43 C 28 42, 44 37, 64 30 C 84 23, 98 26, 118 17 C 130 12, 138 12, 146 10 L 146 48 L 8 48 Z"
                  fill="url(#uptimeSparkGrad)"
                />
                <path
                  d="M 8 43 C 28 42, 44 37, 64 30 C 84 23, 98 26, 118 17 C 130 12, 138 12, 146 10"
                  stroke="#10B981"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="146" cy="10" r="4" fill="#FFFFFF" stroke="#10B981" strokeWidth="2.5" />
              </svg>
            </div>
          </div>

          {/* KPI 3: Avg. Response Time — 236 ms */}
          <div className="bg-white rounded-[22px] border border-[#DCE9FA] shadow-[0_4px_18px_rgba(16,42,86,0.04)] min-h-[112px] h-full px-4 sm:px-5 py-4 flex items-center justify-between gap-3 min-w-0 transition-transform hover:-translate-y-0.5 duration-150">
            <div className="flex items-center gap-3.5 flex-1 min-w-0">
              {/* Orange lightning bolt in circular pale orange background */}
              <div className="w-[48px] h-[48px] sm:w-[50px] sm:h-[50px] rounded-full bg-[#FFF0D9] border border-[#FFE2BA] text-[#F59A16] flex items-center justify-center shrink-0 shadow-2xs">
                <Zap className="w-[23px] h-[23px] stroke-[2.4] fill-[#F59A16]/10" />
              </div>

              <div className="flex flex-col justify-center min-w-0 flex-1">
                <span className="text-[24px] sm:text-[26px] xl:text-[28px] font-[800] text-[#102653] leading-none tabular-nums whitespace-nowrap">
                  236 ms
                </span>
                <span className="text-[12px] sm:text-[12.5px] font-[500] text-[#5879A9] mt-1.5 whitespace-nowrap truncate">
                  Avg. Response Time
                </span>
              </div>
            </div>

            {/* Clean enlarged purple response trend graph */}
            <div className="kpi-sparkline-box">
              <svg viewBox="0 0 156 58" fill="none" className="w-full h-full overflow-hidden">
                <defs>
                  <linearGradient id="latencySparkGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#8957F5" stopOpacity="0.20" />
                    <stop offset="100%" stopColor="#8957F5" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <line x1="8" y1="48" x2="146" y2="48" stroke="#EAF2FA" strokeWidth="1.2" strokeDasharray="3 3" />
                <path
                  d="M 8 41 C 26 43, 40 36, 58 30 C 76 24, 90 32, 110 20 C 124 12, 136 14, 146 10 L 146 48 L 8 48 Z"
                  fill="url(#latencySparkGrad)"
                />
                <path
                  d="M 8 41 C 26 43, 40 36, 58 30 C 76 24, 90 32, 110 20 C 124 12, 136 14, 146 10"
                  stroke="#8957F5"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="146" cy="10" r="4" fill="#FFFFFF" stroke="#8957F5" strokeWidth="2.5" />
              </svg>
            </div>
          </div>

          {/* KPI 4: Active Sessions — 48 */}
          <div className="bg-white rounded-[22px] border border-[#DCE9FA] shadow-[0_4px_18px_rgba(16,42,86,0.04)] min-h-[112px] h-full px-4 sm:px-5 py-4 flex items-center gap-3.5 min-w-0 transition-transform hover:-translate-y-0.5 duration-150">
            {/* Mint users/group symbol in circular mint background */}
            <div className="w-[48px] h-[48px] sm:w-[50px] sm:h-[50px] rounded-full bg-[#E0F6F1] border border-[#C6EFE6] text-[#0DAA92] flex items-center justify-center shrink-0 shadow-2xs">
              <UsersRound className="w-[23px] h-[23px] stroke-[2.2]" />
            </div>

            <div className="flex flex-col justify-center flex-1 min-w-0">
              <span className="text-[24px] sm:text-[26px] xl:text-[28px] font-[800] text-[#102653] leading-none tabular-nums whitespace-nowrap">
                48
              </span>
              <span className="text-[12px] sm:text-[12.5px] font-[500] text-[#5879A9] mt-1.5 whitespace-nowrap truncate">
                Active Sessions
              </span>
            </div>
          </div>
        </div>

        {/* ═══════════════════════════════════════════════════════════════════════
            TWO OPERATIONAL MONITORING PANELS (50/50 Balanced Alignment)
            Card 1: Service Status (5 rows with status pill, full service names)
            Card 2: System Performance (92% Semicircular Gauge + 3 metric boxes)
            ═══════════════════════════════════════════════════════════════════════ */}
        <div className="system-monitoring-grid w-full">
          {/* ───────────────────────────────────────────────────────────────────
              CARD 1: SERVICE STATUS
              Full service names, zero truncation dots, clean operational badges, full vertical rhythm
              ─────────────────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-[24px] border border-[#DCE9FA] shadow-[0_4px_20px_rgba(16,42,86,0.04)] p-5 sm:p-6 xl:p-7 flex flex-col justify-between h-full min-w-0">
            <div className="flex flex-col h-full justify-between min-w-0">
              <div className="min-w-0">
                {/* Card Header: Gear Icon + Service Status Title */}
                <div className="flex items-center justify-between gap-2 pb-3.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="text-[#0878F9] flex items-center justify-center shrink-0">
                      <Settings className="w-[22px] h-[22px] stroke-[2.3]" />
                    </div>
                    <h2 className="text-[20px] sm:text-[22px] font-[750] text-[#102653] tracking-tight m-0 whitespace-nowrap">
                      Service Status
                    </h2>
                  </div>

                  {/* Subtle live telemetry refresh trigger */}
                  <button
                    type="button"
                    onClick={handleRefreshMetrics}
                    className="p-1.5 rounded-lg text-[#5879A9] hover:text-[#0878F9] hover:bg-[#F0F6FF] transition-colors cursor-pointer shrink-0"
                    title="Refresh telemetry"
                  >
                    <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#0878F9]' : ''}`} />
                  </button>
                </div>

                {/* Clean subtle divider */}
                <div className="h-[1px] bg-[#EAF2FA] mb-2" />

                {/* Exactly Five Service Rows (Full text, NO dots, generous spacing) */}
                <div className="divide-y divide-[#F1F6FC]">
                  {services.map((svc) => (
                    <div
                      key={svc.id}
                      onClick={() => {
                        setSelectedService(svc);
                        showToast(`${svc.name}: Verified healthy · Latency ${svc.latency} · Uptime ${svc.uptime}`);
                      }}
                      className="h-[54px] sm:h-[58px] flex items-center justify-between px-2 sm:px-2.5 rounded-[14px] hover:bg-[#F8FBFE] transition-colors cursor-pointer group"
                    >
                      {/* Left: Icon + Service Name (Full text, NO truncate dots) */}
                      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 pr-2 sm:pr-3">
                        <div className="w-7 h-7 sm:w-8 sm:h-8 flex items-center justify-center shrink-0">
                          {svc.iconType === 'application' && (
                            <Monitor className="w-[21px] h-[21px] sm:w-[22px] sm:h-[22px] text-[#0878F9] stroke-[2.1]" />
                          )}
                          {svc.iconType === 'ai-engine' && (
                            <BrainCircuit className="w-[21px] h-[21px] sm:w-[22px] sm:h-[22px] text-[#8957F5] stroke-[2.1]" />
                          )}
                          {svc.iconType === 'eeg-processing' && (
                            <Activity className="w-[21px] h-[21px] sm:w-[22px] sm:h-[22px] text-[#0878F9] stroke-[2.1]" />
                          )}
                          {svc.iconType === 'database' && (
                            <Database className="w-[21px] h-[21px] sm:w-[22px] sm:h-[22px] text-[#0878F9] stroke-[2.1]" />
                          )}
                          {svc.iconType === 'file-storage' && (
                            <Folder className="w-[21px] h-[21px] sm:w-[22px] sm:h-[22px] text-[#0878F9] stroke-[2.1]" />
                          )}
                        </div>

                        <span className="text-[14px] sm:text-[15.5px] font-[600] text-[#102653] whitespace-nowrap group-hover:text-[#0878F9] transition-colors">
                          {svc.name}
                        </span>
                      </div>

                      {/* Right: Latency + Operational Status Badge */}
                      <div className="shrink-0 flex items-center gap-3">
                        <span className="text-[12.5px] text-[#5879A9] font-[550] tabular-nums hidden sm:inline">
                          {svc.latency}
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 rounded-full text-[12px] sm:text-[13px] font-[650] bg-[#DDF8E9] text-[#0BA65C] border border-[#C7F2DC] whitespace-nowrap">
                          <span className="w-2 h-2 rounded-full bg-[#0BA65C]" />
                          Operational
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Bottom Telemetry Status Strip */}
              <div className="pt-3.5 mt-2 border-t border-[#F1F6FC] flex flex-wrap items-center justify-between gap-2 text-[12px] sm:text-[12.5px] font-[550] text-[#5879A9]">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#0BA65C] shrink-0" />
                  All 5 Core Services Operational
                </span>
                <span className="whitespace-nowrap">Updated {lastRefreshedTime}</span>
              </div>
            </div>
          </div>

          {/* ───────────────────────────────────────────────────────────────────
              CARD 2: SYSTEM PERFORMANCE
              Two independent vertical sections:
              SECTION A: Upper Performance Overview (Core Peak | Gauge | Efficiency)
              SECTION B: Lower Resource Metrics (CPU | Memory | Storage)
              ─────────────────────────────────────────────────────────────────── */}
          <div className="bg-white rounded-[24px] border border-[#DCE9FA] shadow-[0_4px_20px_rgba(16,42,86,0.04)] p-5 sm:p-6 xl:p-7 flex flex-col justify-between h-full min-w-0 box-border">
            <div className="flex flex-col h-full justify-between min-w-0">
              <div className="min-w-0">
                {/* Card Header: Bar Chart Icon + System Performance Title */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="text-[#0878F9] flex items-center justify-center shrink-0">
                      <BarChart3 className="w-[22px] h-[22px] stroke-[2.3]" />
                    </div>
                    <h2 className="text-[20px] sm:text-[22px] font-[750] text-[#102653] tracking-tight m-0 whitespace-nowrap">
                      System Performance
                    </h2>
                  </div>

                  <div className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[12.5px] font-[650] bg-[#EBF4FE] text-[#0878F9] border border-[#D5E6FA] whitespace-nowrap shrink-0">
                    <span className="w-2 h-2 rounded-full bg-[#0878F9] animate-pulse" />
                    Live Load
                  </div>
                </div>

                {/* Clean separator matching Card 1 */}
                <div className="h-[1px] bg-[#EAF2FA] mb-5" />

                {/* SECTION A — Upper performance overview */}
                <div className="performance-overview">
                  {/* Left: Core Peak Card */}
                  <div className="flex flex-col items-center justify-center text-center px-2 xl:px-3 py-3.5 sm:py-4 min-h-[116px] rounded-[18px] bg-[#F6F9FD] border border-[#E5EEF9] min-w-0 box-border">
                    <span className="text-[12px] xl:text-[12.5px] font-[600] text-[#5879A9] leading-tight whitespace-nowrap">
                      Core Peak
                    </span>
                    <span className="text-[19px] sm:text-[21px] font-[800] text-[#102653] mt-1.5 leading-none tabular-nums whitespace-nowrap">
                      96.4%
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] xl:text-[11.5px] font-[650] text-[#0BA65C] mt-2.5 bg-[#DDF8E9] px-2.5 py-0.5 rounded-full border border-[#C7F2DC] whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0BA65C] shrink-0" />
                      Optimal
                    </span>
                  </div>

                  {/* Centre: Dedicated Utilization Gauge Wrapper */}
                  <div className="utilization-gauge">
                    <svg
                      viewBox="0 0 240 134"
                      role="img"
                      aria-label={`${SYSTEM_UTILIZATION_DATA.overall}% System Utilization`}
                      className="block w-full max-w-[230px] h-auto max-h-[144px] select-none"
                    >
                      <defs>
                        <linearGradient id="gaugeGradient" x1="0%" y1="100%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#0878F9" />
                          <stop offset="100%" stopColor="#00A3FF" />
                        </linearGradient>
                      </defs>

                      {/* Background Unfilled Arc Track */}
                      <path
                        d="M 36 106 A 84 84 0 0 1 204 106"
                        stroke="#E2EEFC"
                        strokeWidth="16"
                        strokeLinecap="round"
                        fill="none"
                      />

                      {/* Filled Arc (92% of semicircle) */}
                      <path
                        d="M 36 106 A 84 84 0 0 1 204 106"
                        stroke="url(#gaugeGradient)"
                        strokeWidth="16"
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={gaugeCircumference}
                        strokeDashoffset={gaugeOffset}
                        className="transition-all duration-700 ease-out"
                      />

                      {/* Centered Percentage Value */}
                      <text
                        x="120"
                        y="84"
                        textAnchor="middle"
                        fill="#102653"
                        fontSize="36"
                        fontWeight="800"
                        letterSpacing="-0.8"
                        fontFamily="Inter, system-ui, -apple-system, sans-serif"
                      >
                        {SYSTEM_UTILIZATION_DATA.overall}%
                      </text>

                      {/* Label positioned cleanly beneath percentage inside the arch */}
                      <text
                        x="120"
                        y="112"
                        textAnchor="middle"
                        fill="#5879A9"
                        fontSize="12.5"
                        fontWeight="600"
                        fontFamily="Inter, system-ui, -apple-system, sans-serif"
                      >
                        System Utilization
                      </text>
                    </svg>
                  </div>

                  {/* Right: Efficiency Card */}
                  <div className="flex flex-col items-center justify-center text-center px-2 xl:px-3 py-3.5 sm:py-4 min-h-[116px] rounded-[18px] bg-[#F6F9FD] border border-[#E5EEF9] min-w-0 box-border">
                    <span className="text-[12px] xl:text-[12.5px] font-[600] text-[#5879A9] leading-tight whitespace-nowrap">
                      Efficiency
                    </span>
                    <span className="text-[19px] sm:text-[21px] font-[800] text-[#102653] mt-1.5 leading-none tabular-nums whitespace-nowrap">
                      99.1%
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px] xl:text-[11.5px] font-[650] text-[#0878F9] mt-2.5 bg-[#E8F3FF] px-2.5 py-0.5 rounded-full border border-[#D0E6FD] whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#0878F9] shrink-0" />
                      Nominal
                    </span>
                  </div>
                </div>

                {/* SECTION B — Lower resource metrics */}
                <div className="resource-metrics">
                  {/* Metric 1: CPU */}
                  <div className="bg-[#F4F8FD] rounded-[16px] border border-[#E1EDFA] p-3 xl:p-4 text-center flex flex-col justify-between min-w-0 box-border h-full min-h-[116px] transition-transform hover:-translate-y-0.5 duration-150">
                    <div className="flex flex-col items-center">
                      <span className="text-[23px] xl:text-[25px] font-[800] text-[#102653] leading-none tabular-nums">
                        {SYSTEM_UTILIZATION_DATA.cpu}%
                      </span>
                      <span className="text-[12.5px] xl:text-[13px] font-[650] text-[#5879A9] mt-1.5 leading-tight whitespace-nowrap">
                        CPU
                      </span>
                    </div>
                    <div className="mt-3 flex flex-col items-center w-full">
                      <div className="w-full bg-[#DDE9F8] h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-[#0878F9] h-full rounded-full transition-all duration-500"
                          style={{ width: `${SYSTEM_UTILIZATION_DATA.cpu}%` }}
                        />
                      </div>
                      <span className="text-[11px] xl:text-[11.5px] font-[600] text-[#718EB5] mt-2 leading-tight block text-center whitespace-nowrap">
                        12 Cores Active
                      </span>
                    </div>
                  </div>

                  {/* Metric 2: Memory */}
                  <div className="bg-[#F4F8FD] rounded-[16px] border border-[#E1EDFA] p-3 xl:p-4 text-center flex flex-col justify-between min-w-0 box-border h-full min-h-[116px] transition-transform hover:-translate-y-0.5 duration-150">
                    <div className="flex flex-col items-center">
                      <span className="text-[23px] xl:text-[25px] font-[800] text-[#102653] leading-none tabular-nums">
                        {SYSTEM_UTILIZATION_DATA.memory}%
                      </span>
                      <span className="text-[12.5px] xl:text-[13px] font-[650] text-[#5879A9] mt-1.5 leading-tight whitespace-nowrap">
                        Memory
                      </span>
                    </div>
                    <div className="mt-3 flex flex-col items-center w-full">
                      <div className="w-full bg-[#DDE9F8] h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-[#0878F9] h-full rounded-full transition-all duration-500"
                          style={{ width: `${SYSTEM_UTILIZATION_DATA.memory}%` }}
                        />
                      </div>
                      <span className="text-[11px] xl:text-[11.5px] font-[600] text-[#718EB5] mt-2 leading-tight block text-center whitespace-nowrap">
                        23.0 / 32 GB
                      </span>
                    </div>
                  </div>

                  {/* Metric 3: Storage */}
                  <div className="bg-[#F4F8FD] rounded-[16px] border border-[#E1EDFA] p-3 xl:p-4 text-center flex flex-col justify-between min-w-0 box-border h-full min-h-[116px] transition-transform hover:-translate-y-0.5 duration-150">
                    <div className="flex flex-col items-center">
                      <span className="text-[23px] xl:text-[25px] font-[800] text-[#102653] leading-none tabular-nums">
                        {SYSTEM_UTILIZATION_DATA.storage}%
                      </span>
                      <span className="text-[12.5px] xl:text-[13px] font-[650] text-[#5879A9] mt-1.5 leading-tight whitespace-nowrap">
                        Storage
                      </span>
                    </div>
                    <div className="mt-3 flex flex-col items-center w-full">
                      <div className="w-full bg-[#DDE9F8] h-1.5 rounded-full overflow-hidden">
                        <div
                          className="bg-[#0878F9] h-full rounded-full transition-all duration-500"
                          style={{ width: `${SYSTEM_UTILIZATION_DATA.storage}%` }}
                        />
                      </div>
                      <span className="text-[11px] xl:text-[11.5px] font-[600] text-[#718EB5] mt-2 leading-tight block text-center whitespace-nowrap">
                        410 / 1000 GB
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bottom Telemetry Status Strip */}
              <div className="pt-3.5 mt-4 border-t border-[#F1F6FC] flex flex-wrap items-center justify-between gap-2 text-[12px] sm:text-[12.5px] font-[550] text-[#5879A9]">
                <span className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#0878F9] shrink-0" />
                  Inference Core: 12 Threads
                </span>
                <span className="whitespace-nowrap">Load Average: 0.84</span>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
