/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Info,
  ChevronDown,
  Plus,
  Upload,
  UserPlus,
  FileText,
} from 'lucide-react';
import { EEGActivityCategory, ThroughputPoint, QuickActionItem } from '../types/dashboard';

interface AnalyticsGridProps {
  eegCategories: EEGActivityCategory[];
  throughputData: ThroughputPoint[];
  quickActions: QuickActionItem[];
  onTriggerQuickAction: (actionId: string) => void;
  onFilterRangeChange?: (range: string) => void;
}

export const AnalyticsGrid: React.FC<AnalyticsGridProps> = ({
  eegCategories,
  throughputData,
  quickActions,
  onTriggerQuickAction,
  onFilterRangeChange,
}) => {
  const [selectedRange, setSelectedRange] = useState('Last 30 Days');
  const [isRangeOpen, setIsRangeOpen] = useState(false);
  const [hoveredSlice, setHoveredSlice] = useState<string | null>(null);
  const [hoveredThroughputIndex, setHoveredThroughputIndex] = useState<number>(
    throughputData.length - 1
  );

  const ranges = ['Last 7 Days', 'Last 30 Days', 'Last 90 Days', 'Year to Date'];

  const handleSelectRange = (range: string) => {
    setSelectedRange(range);
    setIsRangeOpen(false);
    if (onFilterRangeChange) onFilterRangeChange(range);
  };

  // Color mapping per specification
  const getCategoryColor = (cat: EEGActivityCategory) => {
    switch (cat.id) {
      case 'no-epileptiform':
        return '#2469C9';
      case 'interictal':
        return '#39C8DD';
      case 'suspected-seizure':
        return '#9870ED';
      case 'other-uncertain':
        return '#C6D2E1';
      default:
        return cat.color || '#2469C9';
    }
  };

  // SVG Donut slices:
  // Sized at 136px diameter to give maximum room for full clinical category names
  const donutSize = 136;
  const center = donutSize / 2;
  const strokeWidth = 22;
  const radius = center - strokeWidth / 2; // radius ~ 57px
  const circumference = 2 * Math.PI * radius;

  let accumulatedPercent = 0;
  const donutSlices = eegCategories.map((cat) => {
    const strokeDasharray = `${(cat.percentage / 100) * circumference} ${circumference}`;
    const strokeDashoffset = -((accumulatedPercent / 100) * circumference);
    accumulatedPercent += cat.percentage;
    return {
      ...cat,
      resolvedColor: getCategoryColor(cat),
      strokeDasharray,
      strokeDashoffset,
    };
  });

  // Study Throughput Chart parameters
  // Coordinate frame: 320 x 155
  const chartWidth = 320;
  const chartHeight = 155;
  const paddingLeft = 32;
  const paddingRight = 12;
  const paddingTop = 26;
  const paddingBottom = 22;

  const innerWidth = chartWidth - paddingLeft - paddingRight;
  const innerHeight = chartHeight - paddingTop - paddingBottom;
  const maxY = 80;

  const points = throughputData.map((d, i) => {
    const x = paddingLeft + (i / (throughputData.length - 1)) * innerWidth;
    const y = paddingTop + innerHeight - (d.studies / maxY) * innerHeight;
    return { x, y, ...d };
  });

  // Smooth bezier curve construction
  let curvePath = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cpx = (p0.x + p1.x) / 2;
    curvePath += ` C ${cpx.toFixed(1)} ${p0.y.toFixed(1)}, ${cpx.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }

  const lastPoint = points[points.length - 1];
  const activePoint = points[hoveredThroughputIndex] ?? lastPoint;
  const areaPath = `${curvePath} L ${lastPoint.x.toFixed(1)} ${chartHeight - paddingBottom} L ${points[0].x.toFixed(1)} ${chartHeight - paddingBottom} Z`;

  return (
    <div className="px-4 sm:px-6 lg:px-8 grid grid-cols-1 xl:grid-cols-3 gap-4 items-stretch">
      {/* ────────────────────────────────────────────────────────────
          1. EEG ACTIVITY OVERVIEW CARD (Approx 268px height)
          ──────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-[16px] border border-[#D8E4F2] shadow-[0_3px_12px_rgba(30,70,120,0.05)] p-4 sm:p-[18px] 2xl:p-[18px_20px] flex flex-col justify-between min-h-[268px] min-w-0">
        {/* Header: Title + Info icon on left, Dropdown on right */}
        <div className="flex flex-wrap items-center justify-between gap-1.5 2xl:gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <h3 className="text-[15.5px] 2xl:text-[17.5px] font-bold text-[#10234B] tracking-tight whitespace-nowrap">
              EEG Activity Overview
            </h3>
            <button
              type="button"
              title="Classifications generated via ACNS standard criteria"
              className="text-[#7890AD] hover:text-[#2469C9] transition-colors shrink-0"
            >
              <Info className="w-4 h-4" />
            </button>
          </div>

          {/* Date Range Selector */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsRangeOpen(!isRangeOpen)}
              className="h-[32px] 2xl:h-[34px] px-2 2xl:px-3 bg-[#F4F8FD] border border-[#D8E4F2] rounded-[8px] flex items-center gap-1 2xl:gap-1.5 text-[11.5px] 2xl:text-[12px] font-medium text-[#10234B] hover:border-[#2469C9]/50 transition-colors cursor-pointer"
            >
              <span className="whitespace-nowrap">{selectedRange}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#536A8A]" />
            </button>

            {isRangeOpen && (
              <div className="absolute right-0 top-[38px] w-36 bg-white rounded-lg shadow-lg border border-[#D8E4F2] py-1 z-30">
                {ranges.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleSelectRange(r)}
                    className={`w-full px-3 py-1.5 text-left text-[12px] transition-colors cursor-pointer ${
                      r === selectedRange
                        ? 'bg-[#EAF1F8] text-[#2469C9] font-semibold'
                        : 'text-[#10234B] hover:bg-[#F2F7FD]'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Chart Body: Donut on Left, Legend on Right (Zero Ellipsis on Clinical Terminology) */}
        <div className="grid grid-cols-1 sm:grid-cols-[120px_minmax(0,1fr)] 2xl:grid-cols-[136px_minmax(0,1fr)] items-center gap-3 2xl:gap-4 mt-2 flex-1 min-h-0">
          {/* Donut Chart Container */}
          <div className="relative w-[120px] h-[120px] 2xl:w-[136px] 2xl:h-[136px] flex items-center justify-center shrink-0 mx-auto">
            <svg
              className="w-full h-full -rotate-90 transform"
              viewBox={`0 0 ${donutSize} ${donutSize}`}
            >
              {donutSlices.map((slice) => {
                const isHovered = hoveredSlice === slice.id;
                return (
                  <circle
                    key={slice.id}
                    cx={center}
                    cy={center}
                    r={radius}
                    fill="transparent"
                    stroke={slice.resolvedColor}
                    strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                    strokeDasharray={slice.strokeDasharray}
                    strokeDashoffset={slice.strokeDashoffset}
                    className="transition-all duration-200 cursor-pointer"
                    onMouseEnter={() => setHoveredSlice(slice.id)}
                    onMouseLeave={() => setHoveredSlice(null)}
                  />
                );
              })}
            </svg>

            {/* Central Donut Hole Typography */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none">
              <span className="text-[25px] font-bold text-[#10234B] tracking-tight leading-none tabular-nums">
                1,248
              </span>
              <span className="text-[12px] font-medium text-[#536A8A] mt-1">
                Studies
              </span>
            </div>
          </div>

          {/* Legend: Stacked 2-line layout per item ensuring 100% full text visibility */}
          <div className="min-w-0 flex flex-col justify-center space-y-2 pl-1">
            {donutSlices.map((cat) => {
              const isHovered = hoveredSlice === cat.id;
              return (
                <div
                  key={cat.id}
                  onMouseEnter={() => setHoveredSlice(cat.id)}
                  onMouseLeave={() => setHoveredSlice(null)}
                  className={`py-1 px-1.5 rounded-md transition-colors cursor-pointer ${
                    isHovered ? 'bg-[#F2F7FD]' : ''
                  }`}
                >
                  {/* Line 1: Coloured indicator + complete category name (NEVER truncated) */}
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cat.resolvedColor }}
                    />
                    <span className="text-[12.5px] font-medium text-[#10234B] leading-tight">
                      {cat.label}
                    </span>
                  </div>

                  {/* Line 2: Percentage and count indented under label */}
                  <div className="pl-4.5 mt-0.5 flex items-center gap-1.5 text-[11.5px] tabular-nums">
                    <span className="font-semibold text-[#10234B]">
                      {cat.percentage}%
                    </span>
                    <span className="text-[#7890AD]">·</span>
                    <span className="text-[#536A8A] font-normal">
                      {cat.count}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────────
          2. STUDY THROUGHPUT CARD (Approx 268px height)
          ──────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-[16px] border border-[#D8E4F2] shadow-[0_3px_12px_rgba(30,70,120,0.05)] p-[18px_20px] flex flex-col justify-between min-h-[268px] min-w-0">
        {/* Header */}
        <div className="flex items-center justify-between min-w-0">
          <h3 className="text-[17px] sm:text-[18px] font-bold text-[#10234B] tracking-tight whitespace-nowrap">
            Study Throughput
          </h3>
        </div>

        {/* High-Fidelity SVG Chart with attached tooltip */}
        <div className="relative w-full h-[180px] mt-1 select-none min-w-0">
          <svg
            className="w-full h-full overflow-visible"
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="throughput-subtle-grad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2469C9" stopOpacity="0.16" />
                <stop offset="100%" stopColor="#2469C9" stopOpacity="0.01" />
              </linearGradient>
            </defs>

            {/* Horizontal Gridlines & Y-Axis Labels: 0, 20, 40, 60, 80 */}
            {[0, 20, 40, 60, 80].map((val) => {
              const yPos = paddingTop + innerHeight - (val / maxY) * innerHeight;
              return (
                <g key={val}>
                  <line
                    x1={paddingLeft}
                    y1={yPos}
                    x2={chartWidth - paddingRight}
                    y2={yPos}
                    stroke="#E2ECF8"
                    strokeWidth="1"
                    strokeDasharray={val === 0 ? 'none' : '2 2'}
                  />
                  <text
                    x={paddingLeft - 8}
                    y={yPos + 3.5}
                    textAnchor="end"
                    fontSize="10"
                    fill="#7890AD"
                    className="font-medium tabular-nums"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* X-Axis Tick Labels */}
            {points.map((pt, idx) => {
              if (!['Jan 1', 'Jan 8', 'Jan 15', 'Jan 22', 'Jan 27'].includes(pt.shortDate)) {
                return null;
              }
              return (
                <text
                  key={idx}
                  x={pt.x}
                  y={chartHeight - 4}
                  textAnchor="middle"
                  fontSize="10"
                  fill="#7890AD"
                  className="font-medium"
                >
                  {pt.shortDate}
                </text>
              );
            })}

            {/* Area Fill */}
            <path d={areaPath} fill="url(#throughput-subtle-grad)" />

            {/* Main Smooth Blue Curve Line */}
            <path
              d={curvePath}
              fill="none"
              stroke="#2469C9"
              strokeWidth="2.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Interactive Data Points */}
            {points.map((pt, idx) => {
              const isSelected = idx === hoveredThroughputIndex;
              return (
                <circle
                  key={idx}
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 4.5 : 3}
                  fill={isSelected ? '#2469C9' : '#FFFFFF'}
                  stroke="#2469C9"
                  strokeWidth={isSelected ? 2.5 : 1.5}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHoveredThroughputIndex(idx)}
                />
              );
            })}
          </svg>

          {/* Attached Tooltip Card (positioned dynamically right above the active/latest point) */}
          <div
            className="absolute pointer-events-none transition-all duration-150 z-20"
            style={{
              left: `${(activePoint.x / chartWidth) * 100}%`,
              top: `${(activePoint.y / chartHeight) * 100}%`,
              transform:
                hoveredThroughputIndex >= points.length - 2
                  ? 'translate(-85%, -115%)'
                  : 'translate(-50%, -115%)',
            }}
          >
            <div className="bg-white px-2.5 py-1.5 rounded-[10px] border border-[#D8E4F2] shadow-[0_4px_12px_rgba(20,50,90,0.10)] whitespace-nowrap text-center">
              <div className="text-[12px] font-bold text-[#10234B] leading-tight tabular-nums">
                {activePoint.studies} studies
              </div>
              <div className="text-[10px] font-medium text-[#7890AD] leading-tight mt-0.5">
                {activePoint.date}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────────
          3. QUICK ACTIONS CARD (Approx 268px height)
          ──────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-[16px] border border-[#D8E4F2] shadow-[0_3px_12px_rgba(30,70,120,0.05)] p-[18px_20px] flex flex-col justify-between min-h-[268px] min-w-0">
        {/* Header */}
        <h3 className="text-[17px] sm:text-[18px] font-bold text-[#10234B] tracking-tight whitespace-nowrap mb-1">
          Quick Actions
        </h3>

        {/* 4 Action Rows (Clean 44px icon containers with completely visible unclipped text) */}
        <div className="flex flex-col justify-between flex-1 space-y-1.5">
          {quickActions.map((action) => {
            const renderIcon = () => {
              switch (action.iconName) {
                case 'plus':
                  return <Plus className="w-5 h-5 text-[#2469C9]" strokeWidth={2.2} />;
                case 'upload':
                  return <Upload className="w-5 h-5 text-[#2469C9]" strokeWidth={2} />;
                case 'user-plus':
                  return <UserPlus className="w-5 h-5 text-[#2469C9]" strokeWidth={2} />;
                case 'file-text':
                  return <FileText className="w-5 h-5 text-[#2469C9]" strokeWidth={2} />;
                default:
                  return <Plus className="w-5 h-5 text-[#2469C9]" strokeWidth={2} />;
              }
            };

            return (
              <button
                key={action.id}
                type="button"
                onClick={() => onTriggerQuickAction(action.id)}
                className="w-full grid grid-cols-[44px_minmax(0,1fr)] items-center gap-3 p-1 rounded-xl hover:bg-[#F4F8FD] transition-colors text-left group cursor-pointer"
              >
                {/* 44x44 Icon Container */}
                <div className="w-[44px] h-[44px] rounded-[12px] bg-[#EAF2FD] flex items-center justify-center shrink-0 group-hover:bg-[#DCEBFA] group-hover:scale-105 transition-all duration-150">
                  {renderIcon()}
                </div>

                {/* Title and Description: Fully visible with no truncation */}
                <div className="flex flex-col min-w-0 justify-center">
                  <span className="text-[13.5px] font-semibold text-[#10234B] tracking-tight leading-snug group-hover:text-[#2469C9] transition-colors whitespace-normal">
                    {action.title}
                  </span>
                  <span className="text-[11.5px] font-normal text-[#536A8A] leading-tight whitespace-normal">
                    {action.description}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
