/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  ChevronRight,
  ArrowRight,
  CheckCircle2,
  Clock,
  RotateCw,
  Check,
} from 'lucide-react';
import { StudyRecord, SystemServiceStatus, StudyStatus } from '../types/dashboard';

interface LowerRowProps {
  studies: StudyRecord[];
  systemServices: SystemServiceStatus[];
  onOpenStudy: (study: StudyRecord) => void;
  onViewAllStudies?: () => void;
}

export const LowerRow: React.FC<LowerRowProps> = ({
  studies,
  systemServices,
  onOpenStudy,
  onViewAllStudies,
}) => {
  // Render status badge matching the design reference
  const renderStatusBadge = (status: StudyStatus) => {
    switch (status) {
      case 'Analysis':
      case 'In Analysis':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#EAF2FB] text-[#2469C9] whitespace-nowrap">
            <RotateCw className="w-3 h-3 animate-spin text-[#2469C9]" />
            <span>{status === 'In Analysis' ? 'In Analysis' : 'Analysis'}</span>
          </span>
        );
      case 'Pending Review':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#FFF3E5] text-[#D97706] whitespace-nowrap">
            <Clock className="w-3 h-3 text-[#D97706]" />
            <span>Pending Review</span>
          </span>
        );
      case 'Report Ready':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#EBF9F1] text-[#16A34A] whitespace-nowrap">
            <Check className="w-3.5 h-3.5 text-[#16A34A] stroke-[2.5]" />
            <span>Report Ready</span>
          </span>
        );
      case 'Completed':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#EEF2F6] text-[#334E68] whitespace-nowrap">
            <Check className="w-3.5 h-3.5 text-[#334E68] stroke-[2.5]" />
            <span>Completed</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#EAF2FB] text-[#2469C9] whitespace-nowrap">
            <span>{status}</span>
          </span>
        );
    }
  };

  return (
    <div className="px-4 sm:px-6 lg:px-8 grid grid-cols-1 xl:grid-cols-[minmax(0,2.2fr)_minmax(270px,0.9fr)] gap-4 pb-8 items-stretch">
      {/* ────────────────────────────────────────────────────────────
          1. RECENT STUDIES CARD (72-75% width on desktop)
          ──────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-[16px] border border-[#D8E4F2] shadow-[0_3px_12px_rgba(30,70,120,0.05)] p-[18px_20px] flex flex-col justify-between min-h-[306px] min-w-0">
        {/* Header */}
        <div className="flex items-center justify-between pb-3">
          <h3 className="text-[18px] sm:text-[19px] font-bold text-[#10234B] tracking-tight whitespace-nowrap">
            Recent Studies
          </h3>
          <button
            type="button"
            onClick={onViewAllStudies}
            className="text-[13px] font-semibold text-[#2469C9] hover:text-[#1853A3] flex items-center gap-1 transition-colors cursor-pointer group whitespace-nowrap"
          >
            <span>View All Studies</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        {/* Clean Responsive Table with ZERO horizontal scrolling on desktop */}
        <div className="w-full overflow-x-auto min-w-0">
          <table className="w-full text-left border-collapse select-none">
            <thead>
              <tr className="border-b border-[#EAF1F8] text-[11.5px] 2xl:text-[12px] font-semibold text-[#7890AD] tracking-normal">
                <th className="py-2.5 px-1.5 2xl:px-2 font-semibold whitespace-nowrap">Study ID</th>
                <th className="py-2.5 px-1.5 2xl:px-2.5 font-semibold whitespace-nowrap">Patient</th>
                <th className="py-2.5 px-1.5 2xl:px-2 font-semibold whitespace-nowrap">Study Date</th>
                <th className="py-2.5 px-1.5 2xl:px-2.5 font-semibold whitespace-nowrap">Status</th>
                <th className="py-2.5 px-1.5 2xl:px-2.5 font-semibold whitespace-nowrap">AI Findings</th>
                <th className="py-2.5 px-1.5 2xl:px-2 font-semibold text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F7FD]">
              {studies.map((study) => (
                <tr
                  key={study.id}
                  className="hover:bg-[#F8FBFE] transition-colors group text-[12.5px] 2xl:text-[13px]"
                >
                  {/* Study ID */}
                  <td className="py-3 px-1.5 2xl:px-2 font-semibold whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenStudy(study)}
                      className="text-[#2469C9] hover:underline cursor-pointer"
                    >
                      {study.id}
                    </button>
                  </td>

                  {/* Patient */}
                  <td className="py-3 px-1.5 2xl:px-2.5 font-medium text-[#10234B] whitespace-nowrap">
                    <span>{study.patientName}</span>{' '}
                    <span className="text-[#7890AD] font-normal">
                      ({study.patientGender}, {study.patientAge})
                    </span>
                  </td>

                  {/* Study Date */}
                  <td className="py-3 px-1.5 2xl:px-2 text-[#536A8A] font-medium tabular-nums whitespace-nowrap">
                    {study.studyDate}
                  </td>

                  {/* Status Badge */}
                  <td className="py-3 px-1.5 2xl:px-2.5 whitespace-nowrap">
                    {renderStatusBadge(study.status)}
                  </td>

                  {/* AI Findings */}
                  <td className="py-3 px-1.5 2xl:px-2.5 font-medium text-[#10234B] whitespace-nowrap">
                    {study.aiFindings === '—' ? (
                      <span className="text-[#7890AD]">—</span>
                    ) : (
                      <span
                        className={
                          study.aiFindings.includes('Seizure')
                            ? 'text-[#9870ED] font-semibold'
                            : study.aiFindings.includes('Interictal')
                            ? 'text-[#2469C9] font-medium'
                            : 'text-[#10234B]'
                        }
                      >
                        {study.aiFindings}
                      </span>
                    )}
                  </td>

                  {/* Action Button */}
                  <td className="py-3 px-1.5 2xl:px-2 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onOpenStudy(study)}
                      className="inline-flex items-center gap-1 px-2.5 2xl:px-3 py-1 rounded-[8px] bg-[#EBF3FC] text-[#10234B] hover:bg-[#DCEBFA] hover:text-[#2469C9] text-[12px] font-semibold transition-colors cursor-pointer"
                    >
                      <span>Open</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#536A8A]" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────────
          2. SYSTEM STATUS CARD (25-28% width on desktop)
          ──────────────────────────────────────────────────────────── */}
      <div className="bg-white rounded-[16px] border border-[#D8E4F2] shadow-[0_3px_12px_rgba(30,70,120,0.05)] p-[18px_20px] flex flex-col justify-between min-h-[306px] min-w-0">
        <div>
          {/* Header */}
          <h3 className="text-[18px] sm:text-[19px] font-bold text-[#10234B] tracking-tight mb-2">
            System Status
          </h3>

          {/* Operational Indicator Banner */}
          <div className="flex items-center gap-2 mb-4">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#16A34A] opacity-50" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#16A34A]" />
            </span>
            <span className="text-[13.5px] font-bold text-[#16A34A]">
              All Systems Operational
            </span>
          </div>

          {/* 4 Status Rows */}
          <div className="space-y-2.5">
            {systemServices.map((service) => (
              <div
                key={service.name}
                className="flex items-center justify-between text-[13px] py-1.5 border-b border-[#F2F7FD] last:border-b-0"
              >
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                  <span className="font-medium text-[#10234B]">
                    {service.name}
                  </span>
                </div>
                <span className="text-[12px] font-semibold text-[#16A34A]">
                  {service.status}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Timestamp: Clean, single line with no awkward wrapping and ZERO 99.98% badge */}
        <div className="text-[12px] text-[#7890AD] pt-3 mt-3 border-t border-[#F2F7FD] flex items-center justify-start">
          <span className="whitespace-nowrap">Last checked: Jan 27, 10:24 AM</span>
        </div>
      </div>
    </div>
  );
};
