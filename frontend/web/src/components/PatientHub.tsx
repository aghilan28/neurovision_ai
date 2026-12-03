/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  Users,
  UserPlus,
  Activity,
  Search,
  Filter,
  List,
  Grid,
  ChevronRight,
  ChevronLeft,
  Calendar,
  FileText,
  User,
  Plus,
  Clock,
  ClipboardList,
} from 'lucide-react';
import { PatientRecord } from '../types/dashboard';

interface PatientHubProps {
  patients: PatientRecord[];
  onRegisterPatient: () => void;
  onCreateStudy: (patientId: string) => void;
  onViewProfile: (patientId: string) => void;
}

export const PatientHub: React.FC<PatientHubProps> = ({
  patients,
  onRegisterPatient,
  onCreateStudy,
  onViewProfile,
}) => {
  const [selectedPatientId, setSelectedPatientId] = useState<string>(
    patients[0]?.id || 'NV-P1024'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<
    'all' | 'active' | 'no-recent' | 'recent'
  >('all');
  const [activeTab, setActiveTab] = useState<'overview' | 'studies' | 'clinical' | 'notes'>('overview');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [currentPage, setCurrentPage] = useState(1);

  // Filter patients based on category and search query
  const filteredPatients = useMemo(() => {
    return patients.filter((p) => {
      // Category filter
      if (selectedFilter === 'active' && p.status !== 'Active Study') return false;
      if (selectedFilter === 'no-recent' && p.status !== 'No Recent Studies') return false;
      if (selectedFilter === 'recent' && p.studiesCount > 4) return false;

      // Text search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q) ||
          (p.mrn && p.mrn.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [patients, selectedFilter, searchQuery]);

  // Selected patient data
  const selectedPatient = useMemo(() => {
    return patients.find((p) => p.id === selectedPatientId) || patients[0];
  }, [patients, selectedPatientId]);

  return (
    <div className="w-full flex flex-col min-w-0 bg-[#EDF4FC]">
      {/* ────────────────────────────────────────────────────────────
          1. COMPACT LIGHT-THEMED CLINICAL PAGE HEADER (145-165px)
          ──────────────────────────────────────────────────────────── */}
      <section className="w-full bg-[#EDF4FC] border-b border-[#D8E4F2] pt-6 pb-5 px-4 sm:px-6 lg:px-8">
        <div className="max-w-[1360px] mx-auto w-full min-w-0">
          {/* Top row: Section label + Heading + Register Patient button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <span className="text-[11.5px] font-[650] tracking-[1.1px] text-[#5680E9] uppercase block mb-1">
                PATIENT MANAGEMENT
              </span>
              <h1 className="text-[34px] sm:text-[36px] font-[750] text-[#10234B] tracking-tight leading-[1.1]">
                Patients
              </h1>
              <p className="text-[14px] text-[#536A8A] mt-1 font-normal">
                Manage patient records and EEG study history from one clinical workspace.
              </p>
            </div>

            {/* + Register Patient Button (Aligned with heading, clean 46px height, #2469C9) */}
            <button
              type="button"
              onClick={onRegisterPatient}
              className="h-[46px] px-6 rounded-[12px] bg-[#2469C9] hover:bg-[#1C5BB4] text-white font-[600] text-[13.5px] flex items-center justify-center gap-2 shadow-[0_2px_8px_rgba(36,105,201,0.25)] transition-all cursor-pointer shrink-0 self-start sm:self-auto"
            >
              <Plus className="w-4 h-4 text-white stroke-[2.5]" />
              <span>Register Patient</span>
            </button>
          </div>

          {/* Bottom row: Compact Horizontal Summary Metric Strip */}
          <div className="mt-5 bg-white border border-[#D8E4F2] rounded-[14px] shadow-[0_2px_8px_rgba(25,75,135,0.035)] p-3.5 sm:px-6 sm:py-3.5 md:p-3.5 lg:px-6 lg:py-3.5 grid grid-cols-1 sm:grid-cols-3 md:grid-cols-1 lg:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x md:divide-y md:divide-x-0 lg:divide-y-0 lg:divide-x divide-[#EAF1F8] max-w-[820px] w-full">
            {/* Metric 1: Total Patients */}
            <div className="flex items-center gap-3.5 pb-2.5 sm:py-0 sm:pr-4 md:pb-2.5 md:pr-0 lg:py-0 lg:pr-4 min-w-0">
              <div className="w-[38px] h-[38px] rounded-[10px] bg-[#EBF3FC] text-[#2469C9] flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" strokeWidth={2.2} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[23px] font-bold text-[#10234B] leading-none tabular-nums">
                  1,248
                </span>
                <span className="text-[12px] font-medium text-[#7890AD] mt-1 whitespace-nowrap truncate">
                  Total Patients
                </span>
              </div>
            </div>

            {/* Metric 2: New This Month */}
            <div className="flex items-center gap-3.5 py-2.5 sm:py-0 sm:px-4 md:py-2.5 md:px-0 lg:py-0 lg:px-4 min-w-0">
              <div className="w-[38px] h-[38px] rounded-[10px] bg-[#EAF7EE] text-[#16A34A] flex items-center justify-center shrink-0">
                <UserPlus className="w-4 h-4" strokeWidth={2.2} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[23px] font-bold text-[#10234B] leading-none tabular-nums">
                  86
                </span>
                <span className="text-[12px] font-medium text-[#7890AD] mt-1 whitespace-nowrap truncate">
                  New This Month
                </span>
              </div>
            </div>

            {/* Metric 3: With Active Studies */}
            <div className="flex items-center gap-3.5 pt-2.5 sm:py-0 sm:pl-4 md:pt-2.5 md:pl-0 lg:py-0 lg:pl-4 min-w-0">
              <div className="w-[38px] h-[38px] rounded-[10px] bg-[#F4EFFE] text-[#9870ED] flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" strokeWidth={2.2} />
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[23px] font-bold text-[#10234B] leading-none tabular-nums">
                  42
                </span>
                <span className="text-[12px] font-medium text-[#7890AD] mt-1 whitespace-nowrap truncate">
                  Active Studies
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ────────────────────────────────────────────────────────────
          2. BALANCED TWO-PANEL PATIENT WORKSPACE (min-width: 0, NO OVERFLOW)
          ──────────────────────────────────────────────────────────── */}
      <section className="px-4 sm:px-6 lg:px-8 py-6 w-full min-w-0">
        <div className="max-w-[1360px] mx-auto w-full grid grid-cols-1 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-6 items-stretch min-w-0">
          {/* ────────────────────────────────────────────────────────
              PANEL 1: LEFT PANEL — PATIENT DIRECTORY
              ──────────────────────────────────────────────────────── */}
          <div className="bg-white border border-[#D8E4F2] rounded-[18px] p-4 sm:p-[22px] h-full min-w-0 max-w-full shadow-[0_3px_14px_rgba(25,75,135,0.045)] flex flex-col justify-between overflow-hidden">
            <div>
              {/* Directory Header (Row 1: Title, Row 2: Search + Filter + Views) */}
              <div className="flex flex-col gap-3 pb-3 border-b border-[#F2F7FD]">
                <div className="flex items-center justify-between">
                  <h2 className="text-[22px] font-bold text-[#10234B] tracking-tight whitespace-nowrap">
                    Patient Directory
                  </h2>
                </div>

                <div className="flex items-center gap-2.5 w-full min-w-0">
                  {/* Search Input (Flexible width, 42px height) */}
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-4 h-4 text-[#7890AD] absolute left-3.5 top-1/2 -translate-y-1/2 shrink-0" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search by patient name, ID or MRN..."
                      className="w-full h-[42px] pl-10 pr-3 bg-[#F5F8FD] border border-[#D8E4F2] rounded-[10px] text-[12.5px] text-[#10234B] placeholder-[#7890AD] focus:outline-none focus:border-[#2469C9] focus:bg-white transition-colors"
                    />
                  </div>

                  {/* Filter Button (42x42 px) */}
                  <button
                    type="button"
                    title="Filter options"
                    className="w-[42px] h-[42px] rounded-[10px] border border-[#D8E4F2] bg-white hover:bg-[#F5F8FD] text-[#536A8A] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Filter className="w-4 h-4" />
                  </button>

                  {/* View Mode Toggle: List / Grid */}
                  <div className="flex items-center rounded-[10px] border border-[#D8E4F2] bg-[#F5F8FD] p-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      className={`w-[34px] h-[34px] rounded-[8px] flex items-center justify-center transition-colors cursor-pointer ${
                        viewMode === 'list'
                          ? 'bg-[#2469C9] text-white shadow-xs'
                          : 'text-[#7890AD] hover:text-[#10234B]'
                      }`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      className={`w-[34px] h-[34px] rounded-[8px] flex items-center justify-center transition-colors cursor-pointer ${
                        viewMode === 'grid'
                          ? 'bg-[#2469C9] text-white shadow-xs'
                          : 'text-[#7890AD] hover:text-[#10234B]'
                      }`}
                    >
                      <Grid className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Patient Category Filter Pills (Internal Horizontal Scroll, NEVER overflows panel) */}
              <div className="flex gap-2 overflow-x-auto no-scrollbar w-full min-w-0 py-3">
                {[
                  { id: 'all', label: 'All Patients (1,248)' },
                  { id: 'active', label: 'Active Studies (42)' },
                  { id: 'no-recent', label: 'No Recent Studies (896)' },
                  { id: 'recent', label: 'Recently Added (86)' },
                ].map((tab) => {
                  const isSelected = selectedFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSelectedFilter(tab.id as typeof selectedFilter)}
                      className={`h-[36px] px-3.5 rounded-full text-[12px] font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                        isSelected
                          ? 'bg-[#2469C9] text-white shadow-xs'
                          : 'bg-white border border-[#D8E4F2] text-[#10234B] hover:bg-[#F5F8FD]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Patient Directory List / Grid Views */}
              {viewMode === 'list' ? (
                <div className="space-y-[6px]">
                  {filteredPatients.map((patient) => {
                    const isSelected = selectedPatientId === patient.id;
                    return (
                      <div
                        key={patient.id}
                        onClick={() => setSelectedPatientId(patient.id)}
                        className={`w-full min-h-[64px] px-3 sm:px-3.5 py-2.5 rounded-[10px] transition-all cursor-pointer select-none min-w-0 ${
                          isSelected
                            ? 'bg-[#EDF4FC] border border-[#C7DDF8] border-l-[3px] border-l-[#2469C9]'
                            : 'bg-white hover:bg-[#F5F8FD] border border-[#F2F7FD]'
                        }`}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1.55fr)_minmax(78px,0.8fr)_minmax(80px,0.8fr)_minmax(88px,0.95fr)] items-center gap-2 sm:gap-3 w-full min-w-0">
                          {/* Column 1: Avatar + Name & ID vertically stacked */}
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <div className="flex items-center gap-3 min-w-0 flex-1">
                              <div
                                className={`w-[38px] h-[38px] rounded-[10px] flex items-center justify-center shrink-0 font-bold text-[13px] ${
                                  isSelected
                                    ? 'bg-[#D3E5FA] text-[#185CB8]'
                                    : 'bg-[#EBF3FC] text-[#2469C9]'
                                }`}
                              >
                                {patient.initials}
                              </div>
                              <div className="flex flex-col min-w-0">
                                <span className="font-[600] text-[#10234B] text-[13.5px] truncate leading-tight">
                                  {patient.name}
                                </span>
                                <span className="text-[11.5px] font-[500] text-[#7890AD] leading-tight mt-0.5 truncate">
                                  {patient.id}
                                </span>
                              </div>
                            </div>
                            <span className="sm:hidden text-[11.5px] font-[500] text-[#536A8A] whitespace-nowrap tabular-nums shrink-0">
                              {patient.lastStudyDate}
                            </span>
                          </div>

                          {/* Mobile combined metadata row */}
                          <div className="flex sm:hidden items-center justify-between pl-[50px] text-[12px]">
                            <span className="font-[500] text-[#536A8A] whitespace-nowrap">
                              {patient.age} yrs · {patient.gender}
                            </span>
                            <span className="flex items-center gap-1.5 text-[#2469C9] font-[600] whitespace-nowrap">
                              <Activity className="w-3.5 h-3.5 shrink-0" />
                              <span>{patient.studiesCount} studies</span>
                            </span>
                          </div>

                          {/* Column 2: Demographics (Desktop/Tablet) */}
                          <div className="hidden sm:block text-[12.5px] font-[500] text-[#536A8A] whitespace-nowrap truncate">
                            {patient.age} yrs · {patient.gender}
                          </div>

                          {/* Column 3: Study count (Desktop/Tablet) */}
                          <div className="hidden sm:flex items-center gap-1.5 text-[#2469C9] text-[12.5px] font-[600] whitespace-nowrap">
                            <Activity className="w-3.5 h-3.5 shrink-0" />
                            <span>{patient.studiesCount} studies</span>
                          </div>

                          {/* Column 4: Last study date (Desktop/Tablet) */}
                          <div className="hidden sm:block text-[12px] font-[500] text-[#536A8A] whitespace-nowrap text-right tabular-nums pr-1">
                            {patient.lastStudyDate}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {filteredPatients.map((patient) => {
                    const isSelected = selectedPatientId === patient.id;
                    return (
                      <div
                        key={patient.id}
                        onClick={() => setSelectedPatientId(patient.id)}
                        className={`p-3.5 rounded-[12px] transition-all cursor-pointer select-none flex flex-col justify-between gap-3 min-w-0 ${
                          isSelected
                            ? 'bg-[#EDF4FC] border border-[#C7DDF8] border-t-[3px] border-t-[#2469C9]'
                            : 'bg-white hover:bg-[#F5F8FD] border border-[#E5EEF8]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-[38px] h-[38px] rounded-[10px] flex items-center justify-center shrink-0 font-bold text-[13px] ${
                              isSelected
                                ? 'bg-[#D3E5FA] text-[#185CB8]'
                                : 'bg-[#EBF3FC] text-[#2469C9]'
                            }`}
                          >
                            {patient.initials}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="font-[650] text-[#10234B] text-[13.5px] truncate leading-tight">
                              {patient.name}
                            </span>
                            <span className="text-[11.5px] font-[500] text-[#7890AD] leading-tight mt-0.5 truncate">
                              {patient.id} · {patient.age}y {patient.gender}
                            </span>
                          </div>
                        </div>
                        <div className="pt-2 border-t border-[#EDF2F8] flex items-center justify-between text-[11.5px]">
                          <span className="flex items-center gap-1 text-[#2469C9] font-semibold">
                            <Activity className="w-3.5 h-3.5" />
                            {patient.studiesCount} studies
                          </span>
                          <span className="text-[#536A8A] tabular-nums">{patient.lastStudyDate}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Directory Pagination Bottom Bar */}
            <div className="pt-4 mt-4 border-t border-[#F2F7FD] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[12px] text-[#7890AD]">
              <span>Showing 1–6 of 1,248 patients</span>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="w-[28px] h-[28px] rounded-[7px] border border-[#D8E4F2] bg-white hover:bg-[#F5F8FD] flex items-center justify-center text-[#536A8A] cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                {[1, 2, 3, 4, 5].map((page) => (
                  <button
                    key={page}
                    type="button"
                    onClick={() => setCurrentPage(page)}
                    className={`w-[28px] h-[28px] rounded-[7px] text-[12px] font-semibold flex items-center justify-center transition-colors cursor-pointer ${
                      currentPage === page
                        ? 'bg-[#2469C9] text-white'
                        : 'bg-white border border-[#D8E4F2] text-[#10234B] hover:bg-[#F5F8FD]'
                    }`}
                  >
                    {page}
                  </button>
                ))}
                <button
                  type="button"
                  className="w-[28px] h-[28px] rounded-[7px] border border-[#D8E4F2] bg-white hover:bg-[#F5F8FD] flex items-center justify-center text-[#536A8A] cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* ────────────────────────────────────────────────────────
              PANEL 2: RIGHT PANEL — SELECTED PATIENT DETAIL
              ──────────────────────────────────────────────────────── */}
          <div className="bg-white border border-[#D8E4F2] rounded-[18px] p-4 sm:p-[22px] h-full min-w-0 max-w-full shadow-[0_3px_14px_rgba(25,75,135,0.045)] flex flex-col justify-between overflow-hidden">
            <div className="space-y-5 min-w-0">
              {/* 1. Patient Identity Header */}
              <div className="flex items-start gap-3.5 w-full min-w-0">
                {/* 64x64 Avatar */}
                <div className="w-[56px] h-[56px] sm:w-[64px] sm:h-[64px] rounded-[15px] bg-[#DCEBFC] text-[#2469C9] font-[700] text-[22px] sm:text-[26px] flex items-center justify-center shrink-0">
                  {selectedPatient.initials}
                </div>

                {/* Identity Content Area */}
                <div className="flex flex-col min-w-0 flex-1 gap-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <h3 className="text-[19px] sm:text-[21px] font-[700] text-[#10234B] tracking-tight truncate leading-tight">
                        {selectedPatient.name}
                      </h3>
                      <div className="text-[13px] font-[500] text-[#7890AD] leading-tight mt-0.5">
                        {selectedPatient.id}
                      </div>
                    </div>

                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E5F7EE] text-[#159B55] text-[12px] font-[600] whitespace-nowrap shrink-0">
                      <span className="w-2 h-2 rounded-full bg-[#159B55]" />
                      <span>{selectedPatient.status}</span>
                    </div>
                  </div>

                  <div className="text-[12.5px] text-[#536A8A] font-normal leading-snug">
                    {selectedPatient.gender} · {selectedPatient.age} years · DOB: {selectedPatient.dob}
                  </div>
                </div>
              </div>

              {/* 2. Patient Detail Tabs (Overview, Studies, Clinical Info, Notes) */}
              <div className="flex items-center gap-1 p-1 bg-[#F3F7FC] rounded-[24px] border border-[#D8E4F2] w-full min-w-0 min-h-[46px] overflow-x-auto no-scrollbar">
                {[
                  { id: 'overview', label: 'Overview' },
                  { id: 'studies', label: 'Studies' },
                  { id: 'clinical', label: 'Clinical Info' },
                  { id: 'notes', label: 'Notes' },
                ].map((t) => {
                  const isSelected = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id as typeof activeTab)}
                      className={`flex-1 min-w-fit px-3 h-[38px] rounded-[20px] text-[12.5px] font-[600] transition-all cursor-pointer whitespace-nowrap text-center flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#2469C9] text-white shadow-xs'
                          : 'text-[#536A8A] hover:text-[#10234B]'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* 3. Overview Metric Tiles — Structured 2x2 Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full min-w-0">
                {/* Tile 1: Continuous EEG / Monitoring Mode */}
                <div className="min-h-[88px] rounded-[13px] bg-[#F5F8FD] border border-[#D8E4F2] p-3.5 flex items-center gap-3 min-w-0">
                  <div className="w-[42px] h-[42px] rounded-[12px] bg-[#EAF2FC] text-[#2469C9] flex items-center justify-center shrink-0">
                    <ClipboardList className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="flex flex-col min-w-0 justify-center">
                    <span className="text-[13.5px] font-[600] text-[#10234B] leading-tight">
                      Continuous EEG
                    </span>
                    <span className="text-[12px] font-normal text-[#7890AD] mt-0.5">
                      Monitoring Mode
                    </span>
                  </div>
                </div>

                {/* Tile 2: 4 / EEG Studies */}
                <div className="min-h-[88px] rounded-[13px] bg-[#F5F8FD] border border-[#D8E4F2] p-3.5 flex items-center gap-3 min-w-0">
                  <div className="w-[42px] h-[42px] rounded-[12px] bg-[#EAF2FC] text-[#2469C9] flex items-center justify-center shrink-0">
                    <Activity className="w-5 h-5" strokeWidth={2} />
                  </div>
                  <div className="flex flex-col min-w-0 justify-center">
                    <span className="text-[25px] font-[700] text-[#10234B] leading-none tabular-nums">
                      {selectedPatient.studiesCount}
                    </span>
                    <span className="text-[12px] font-normal text-[#7890AD] mt-1">
                      EEG Studies
                    </span>
                  </div>
                </div>

                {/* Tile 3: Jan 27, 2025 / Last Study */}
                <div className="min-h-[88px] rounded-[13px] bg-[#F5F8FD] border border-[#D8E4F2] p-3.5 flex items-center gap-3 min-w-0">
                  <div className="w-[42px] h-[42px] rounded-[12px] bg-[#EAF2FC] text-[#2469C9] flex items-center justify-center shrink-0">
                    <Calendar className="w-5 h-5 text-[#2469C9]" strokeWidth={2} />
                  </div>
                  <div className="flex flex-col min-w-0 justify-center">
                    <span className="text-[14px] font-[600] text-[#10234B] leading-tight tabular-nums whitespace-nowrap">
                      {selectedPatient.lastStudyDate}
                    </span>
                    <span className="text-[12px] font-normal text-[#7890AD] mt-0.5">
                      Last Study
                    </span>
                  </div>
                </div>

                {/* Tile 4: Recurrent Seizures / Indication */}
                <div className="min-h-[88px] rounded-[13px] bg-[#F5F8FD] border border-[#D8E4F2] p-3.5 flex items-center gap-3 min-w-0">
                  <div className="w-[42px] h-[42px] rounded-[12px] bg-[#F4EFFE] text-[#9870ED] flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5 text-[#9870ED]" strokeWidth={2} />
                  </div>
                  <div className="flex flex-col min-w-0 justify-center">
                    <span className="text-[13.5px] font-[600] text-[#10234B] leading-snug line-clamp-2">
                      {selectedPatient.indication}
                    </span>
                    <span className="text-[12px] font-normal text-[#7890AD] mt-0.5">
                      Indication
                    </span>
                  </div>
                </div>
              </div>

              {/* 4. Clinical Summary (Two-column layout with consistent start position) */}
              <div className="pt-2">
                <div className="flex items-center gap-2 mb-3">
                  <div className="w-[28px] h-[28px] rounded-full bg-[#EBF3FC] text-[#2469C9] flex items-center justify-center">
                    <FileText className="w-3.5 h-3.5" />
                  </div>
                  <h4 className="text-[15px] font-bold text-[#10234B]">
                    Clinical Summary
                  </h4>
                </div>

                <div className="space-y-1 text-[13px] border-t border-[#F2F7FD] pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-1 sm:gap-3.5 py-2.5 border-b border-[#EDF2F8] items-start">
                    <span className="text-[#536A8A] font-[600]">
                      Diagnosis (Working)
                    </span>
                    <span className="text-[#10234B] font-normal">
                      {selectedPatient.workingDiagnosis}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] gap-1 sm:gap-3.5 py-2.5 items-start">
                    <span className="text-[#536A8A] font-[600]">
                      Medications
                    </span>
                    <span className="text-[#10234B] font-normal">
                      {selectedPatient.medications}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* 5. Bottom Action Buttons (Equal width, 48px height, fully visible) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-5 border-t border-[#F2F7FD] mt-4">
              {/* Button 1: View Full Profile */}
              <button
                type="button"
                onClick={() => onViewProfile(selectedPatient.id)}
                className="h-[48px] rounded-[12px] bg-white border border-[#2469C9] text-[#2469C9] hover:bg-[#EAF2FB] font-[600] text-[13.5px] flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <User className="w-4 h-4" />
                <span>View Full Profile</span>
              </button>

              {/* Button 2: Create New Study */}
              <button
                type="button"
                onClick={() => onCreateStudy(selectedPatient.id)}
                className="h-[48px] rounded-[12px] bg-[#2469C9] hover:bg-[#1C5BB4] text-white font-[600] text-[13.5px] flex items-center justify-center gap-2 shadow-[0_2px_8px_rgba(36,105,201,0.25)] transition-all cursor-pointer"
              >
                <Activity className="w-4 h-4 text-white" />
                <span>Create New Study</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
