/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Layers, Activity, ClipboardCheck, FileText } from 'lucide-react';
import { KPIMetric } from '../types/dashboard';

interface KPICardProps {
  metric: KPIMetric;
  onClick?: () => void;
}

export const KPICard: React.FC<KPICardProps> = ({ metric, onClick }) => {
  // Render clean clinical icon with customized color
  const renderIcon = () => {
    const iconColor = metric.iconColor || '#2469C9';
    switch (metric.id) {
      case 'total-studies':
        return <Layers className="w-5 h-5" style={{ color: iconColor }} strokeWidth={2} />;
      case 'in-analysis':
        return <Activity className="w-5 h-5" style={{ color: iconColor }} strokeWidth={2} />;
      case 'pending-review':
        return <ClipboardCheck className="w-5 h-5" style={{ color: iconColor }} strokeWidth={2} />;
      case 'ready-for-report':
        return <FileText className="w-5 h-5" style={{ color: iconColor }} strokeWidth={2} />;
      default:
        return <Layers className="w-5 h-5" style={{ color: iconColor }} strokeWidth={2} />;
    }
  };

  // Dedicated trend text color class
  const getTrendColorClass = () => {
    switch (metric.trendColor) {
      case 'green':
        return 'text-[#16A34A]';
      case 'orange':
        return 'text-[#EA8A19]';
      case 'blue':
        return 'text-[#2469C9]';
      default:
        return 'text-[#16A34A]';
    }
  };

  // Sparkline generator strictly bounded in an 86 x 30 box with no overlap
  const renderSparkline = () => {
    const data = metric.sparklineData;
    const width = 86;
    const height = 30;
    const paddingX = 3;
    const paddingY = 4;

    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;

    const points = data.map((val, idx) => {
      const x = paddingX + (idx / (data.length - 1)) * (width - paddingX * 2);
      const y = height - paddingY - ((val - min) / range) * (height - paddingY * 2);
      return { x, y };
    });

    // Cubic bezier path for smooth clinical waveform
    let pathD = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const current = points[i];
      const next = points[i + 1];
      const controlX = (current.x + next.x) / 2;
      pathD += ` C ${controlX.toFixed(1)} ${current.y.toFixed(1)}, ${controlX.toFixed(1)} ${next.y.toFixed(1)}, ${next.x.toFixed(1)} ${next.y.toFixed(1)}`;
    }

    const areaD = `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${height} L ${points[0].x.toFixed(1)} ${height} Z`;
    const gradientId = `spark-grad-${metric.id}`;

    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="overflow-hidden shrink-0 block"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={metric.sparklineColor} stopOpacity="0.10" />
            <stop offset="100%" stopColor={metric.sparklineColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <path d={areaD} fill={`url(#${gradientId})`} />
        <path
          d={pathD}
          fill="none"
          stroke={metric.sparklineColor}
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  };

  const trendPercentage = metric.trendPercentage || metric.trend.split(' vs.')[0];
  const trendPeriod = metric.trendPeriod || 'vs. last 7 days';

  return (
    <div
      onClick={onClick}
      className="bg-white rounded-[16px] border border-[#D8E4F2] shadow-[0_3px_12px_rgba(30,70,120,0.05)] p-4 2xl:p-[18px] flex flex-col justify-between h-[164px] 2xl:h-[174px] transition-all duration-150 hover:shadow-[0_4px_16px_rgba(30,70,120,0.09)] hover:border-[#2469C9]/35 cursor-pointer select-none group overflow-hidden min-w-0"
    >
      {/* REGION A: Primary Metric (Two-Column Layout with Icon Container) */}
      <div className="grid grid-cols-[44px_minmax(0,1fr)] 2xl:grid-cols-[48px_minmax(0,1fr)] items-center gap-3 2xl:gap-3.5 min-w-0">
        <div
          className="w-[44px] h-[44px] 2xl:w-[48px] 2xl:h-[48px] rounded-[13px] 2xl:rounded-[14px] flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
          style={{ backgroundColor: metric.iconBgColor || '#EAF2FD' }}
        >
          {renderIcon()}
        </div>

        <div className="min-w-0 flex flex-col justify-center">
          <span className="text-[13px] 2xl:text-[14px] font-medium text-[#536A8A] leading-snug whitespace-nowrap truncate">
            {metric.label}
          </span>
          <span className="text-[30px] 2xl:text-[35px] font-bold text-[#10234B] tracking-tight leading-none mt-1.5 tabular-nums whitespace-nowrap">
            {metric.value}
          </span>
        </div>
      </div>

      {/* REGION B: Trend & Sparkline (Strictly Collision-Free Horizontal Flex Row) */}
      <div className="flex items-center justify-between gap-2 min-w-0 mt-auto pt-2">
        {/* Trend Info: Left-aligned, two compact levels */}
        <div className="flex-1 min-w-0 flex flex-col justify-center">
          <span className={`text-[12.5px] 2xl:text-[13px] font-semibold tracking-tight leading-tight whitespace-nowrap ${getTrendColorClass()}`}>
            {trendPercentage}
          </span>
          <span className="text-[11px] font-normal text-[#7890AD] leading-tight mt-0.5 whitespace-nowrap truncate">
            {trendPeriod}
          </span>
        </div>

        {/* Dedicated Sparkline Slot */}
        <div className="w-[70px] 2xl:w-[86px] h-[28px] 2xl:h-[30px] shrink-0 overflow-hidden flex items-center justify-end">
          {renderSparkline()}
        </div>
      </div>
    </div>
  );
};

interface KPIGridProps {
  metrics: KPIMetric[];
  onSelectMetric?: (metricId: string) => void;
}

export const KPIGrid: React.FC<KPIGridProps> = ({ metrics, onSelectMetric }) => {
  return (
    <div className="px-4 sm:px-6 lg:px-8 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
      {metrics.map((m) => (
        <KPICard
          key={m.id}
          metric={m}
          onClick={() => onSelectMetric && onSelectMetric(m.id)}
        />
      ))}
    </div>
  );
};
