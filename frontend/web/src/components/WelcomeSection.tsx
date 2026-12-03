/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Calendar as CalendarIcon } from 'lucide-react';

interface WelcomeSectionProps {
  currentDateText?: string;
  onDateChange?: (newDate: string) => void;
}

export const WelcomeSection: React.FC<WelcomeSectionProps> = ({
  currentDateText = 'Mon, Jan 27, 2025',
  onDateChange,
}) => {
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(currentDateText);

  const dates = [
    'Fri, Jan 24, 2025',
    'Sat, Jan 25, 2025',
    'Sun, Jan 26, 2025',
    'Mon, Jan 27, 2025 (Today)',
    'Tue, Jan 28, 2025',
  ];

  const handleSelectDate = (d: string) => {
    const cleanDate = d.replace(' (Today)', '');
    setSelectedDate(cleanDate);
    if (onDateChange) onDateChange(cleanDate);
    setIsCalendarOpen(false);
  };

  return (
    <div className="relative w-full min-h-[144px] sm:min-h-[160px] py-5 sm:py-4 px-4 sm:px-6 lg:px-8 flex items-center justify-between overflow-hidden select-none">
      {/* Left: Heading, Description, Date Selector */}
      <div className="relative z-10 flex flex-col items-start justify-center max-w-[560px] min-w-0">
        <h1 className="text-[24px] sm:text-[32px] lg:text-[34px] font-bold text-[#10234B] tracking-tight leading-tight sm:leading-none sm:whitespace-nowrap">
          Good Morning, Dr. Mehta
        </h1>
        <p className="text-[15px] sm:text-[16px] text-[#536A8A] font-normal mt-2 leading-normal">
          Here's your NeuroVision overview for today.
        </p>

        {/* Date Selector Card */}
        <div className="relative mt-3.5">
          <button
            onClick={() => setIsCalendarOpen(!isCalendarOpen)}
            className="h-[40px] px-3.5 bg-white border border-[#D8E4F2] rounded-[10px] shadow-[0_2px_6px_rgba(20,50,90,0.04)] flex items-center gap-2.5 text-[14px] font-medium text-[#10234B] hover:border-[#2469C9]/50 transition-colors cursor-pointer group"
          >
            <CalendarIcon className="w-4 h-4 text-[#2469C9] group-hover:scale-105 transition-transform" />
            <span className="tabular-nums">{selectedDate}</span>
          </button>

          {/* Quick Date Picker Popover */}
          {isCalendarOpen && (
            <div className="absolute left-0 top-[46px] w-64 bg-white rounded-xl shadow-xl border border-[#D8E4F2] p-2 z-40 animate-in fade-in zoom-in-95 duration-100">
              <div className="flex items-center justify-between px-2 py-1.5 border-b border-[#F2F7FD] mb-1">
                <span className="text-[12px] font-bold uppercase tracking-wider text-[#7890AD]">
                  Select Clinical Shift
                </span>
                <span className="text-[11px] font-semibold text-[#2469C9]">Jan 2025</span>
              </div>
              <div className="space-y-0.5">
                {dates.map((d) => (
                  <button
                    key={d}
                    onClick={() => handleSelectDate(d)}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-left text-[13px] flex items-center justify-between transition-colors ${
                      d.includes(selectedDate)
                        ? 'bg-[#EAF1F8] text-[#2469C9] font-semibold'
                        : 'text-[#10234B] hover:bg-[#F2F7FD]'
                    }`}
                  >
                    <span>{d}</span>
                    {d.includes(selectedDate) && (
                      <span className="w-1.5 h-1.5 rounded-full bg-[#2469C9]" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Clean Anatomical Brain & Horizontal Waveform Artwork (Soft atmospheric blend, zero text) */}
      <div className="hidden sm:flex absolute right-0 top-0 bottom-0 w-[55%] max-w-[620px] pointer-events-none select-none overflow-hidden items-center justify-end">
        <img
          src="/assets/welcome_brain_waveform_clean.png"
          alt=""
          aria-hidden="true"
          className="h-full w-auto object-contain object-right opacity-85 mix-blend-multiply filter contrast-105"
        />
        {/* Soft feather gradient on the left edge for seamless canvas integration */}
        <div className="absolute inset-y-0 left-0 w-28 bg-gradient-to-r from-[#EEF5FD] to-transparent pointer-events-none" />
      </div>
    </div>
  );
};
