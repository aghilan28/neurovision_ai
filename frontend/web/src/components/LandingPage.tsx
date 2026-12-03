/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  Activity,
  ArrowRight,
  Brain,
  FileCheck2,
  Lock,
  ShieldCheck,
  Waves,
} from 'lucide-react';
import { HeroBrainTelemetry } from './HeroBrainTelemetry';

interface LandingPageProps {
  onNavigateLogin: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigateLogin }) => {
  return (
    <div className="min-h-screen bg-[#EEF5FD] text-[#10234B] flex flex-col">
      {/* 1. Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 h-[76px] bg-white/95 backdrop-blur-sm border-b border-[#D8E4F2]">
        <div className="max-w-[1280px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 text-[#10234B] whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#2469C9] rounded-lg"
          >
            <div className="w-9 h-9 rounded-[10px] bg-[#2469C9] flex items-center justify-center shrink-0">
              <svg
                className="w-5 h-5 text-white"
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
            <span className="text-[20px] font-bold tracking-tight whitespace-nowrap">
              NeuroVision<sup className="text-[11px] font-semibold text-[#536A8A] ml-0.5">™</sup>
            </span>
          </a>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-[14px] font-medium text-[#536A8A]"
          >
            <a
              href="#capabilities"
              className="hover:text-[#10234B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#workflow"
              className="hover:text-[#10234B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Clinical Workflow
            </a>
            <a
              href="#standards"
              className="hover:text-[#10234B] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Standards
            </a>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onNavigateLogin}
              className="h-[42px] px-5 rounded-[11px] bg-[#2469C9] hover:bg-[#1C5BB4] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_2px_10px_rgba(36,105,201,0.24)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Sign In</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          </div>
        </div>
      </header>

      {/* 2. Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-br from-[#062352] via-[#0B3975] to-[#0E2864] text-white">
        <div
          className="absolute inset-0 pointer-events-none opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #FFFFFF 1px, transparent 1px), linear-gradient(to bottom, #FFFFFF 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />

        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24 relative z-10 grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] gap-10 lg:gap-12 items-center">
          <div className="min-w-0">
            <p className="text-[13px] font-semibold tracking-[0.12em] uppercase text-[#7CC4FF] mb-3">
              Clinical EEG Diagnostic Platform
            </p>
            <h1
              className="font-bold tracking-tight text-white leading-[1.12] m-0"
              style={{ fontSize: 'clamp(2.25rem, 3.8vw, 3.35rem)', textWrap: 'balance' }}
            >
              Precision neurodiagnostic review for high-volume EEG teams.
            </h1>
            <p className="text-[16px] sm:text-[17px] text-[#D4E4FA] leading-relaxed mt-5 max-w-[580px]">
              NeuroVision unifies multi-channel EDF+ waveform inspection, automated epileptiform spike detection, longitudinal patient history, and ACNS-compliant clinical sign-off in one secure workspace.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={onNavigateLogin}
                className="h-[48px] px-6 rounded-[12px] bg-[#2469C9] hover:bg-[#1A56AC] text-white text-[14.5px] font-semibold inline-flex items-center justify-center gap-2.5 shadow-[0_6px_22px_rgba(8,120,249,0.35)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Clinician Sign In</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>

              <a
                href="#capabilities"
                className="h-[48px] px-5 rounded-[12px] border border-white/25 hover:bg-white/10 text-white text-[14.5px] font-medium inline-flex items-center justify-center transition-colors whitespace-nowrap shrink-0"
              >
                Explore Platform
              </a>
            </div>

            <div className="mt-8 pt-6 border-t border-white/15 flex flex-wrap items-center gap-x-6 gap-y-2 text-[13px] text-[#B7D2F5]">
              <span>ACNS 10-20 Standard</span>
              <span aria-hidden="true">·</span>
              <span>EDF / EDF+ / BDF Telemetry</span>
              <span aria-hidden="true">·</span>
              <span>Role-Based Clinical Governance</span>
            </div>
          </div>

          {/* Focal Clinical Visual Surface */}
          <div className="bg-[#08224D]/90 border border-white/15 rounded-[22px] p-5 sm:p-6 shadow-[0_24px_60px_rgba(3,15,38,0.45)] flex flex-col justify-between">
            <HeroBrainTelemetry />

            <div className="mt-5 grid grid-cols-3 gap-4 pt-4 border-t border-white/10">
              <div>
                <div className="text-[22px] sm:text-[26px] font-bold text-white tabular-nums leading-none">
                  512 Hz
                </div>
                <div className="text-[12px] text-[#A8C6EE] mt-1.5">
                  Sampling Fidelity
                </div>
              </div>
              <div>
                <div className="text-[22px] sm:text-[26px] font-bold text-white tabular-nums leading-none">
                  19–128
                </div>
                <div className="text-[12px] text-[#A8C6EE] mt-1.5">
                  Channel Montages
                </div>
              </div>
              <div>
                <div className="text-[22px] sm:text-[26px] font-bold text-white tabular-nums leading-none">
                  99.9%
                </div>
                <div className="text-[12px] text-[#A8C6EE] mt-1.5">
                  Audit Availability
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Core Clinical Capabilities */}
      <section id="capabilities" className="scroll-mt-[76px] max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="max-w-[680px]">
          <p className="text-[12.5px] font-semibold tracking-[0.1em] uppercase text-[#2469C9] mb-2">
            Core Capabilities
          </p>
          <h2 className="text-[28px] sm:text-[34px] font-bold text-[#10234B] tracking-tight leading-tight">
            Built for diagnostic clarity from recording intake to physician sign-off.
          </h2>
        </div>

        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 md:auto-rows-fr gap-6 items-stretch">
          <article className="h-full bg-white rounded-[20px] border border-[#D8E4F2] p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5 text-[#2469C9]">
                <Waves className="w-5 h-5 shrink-0" />
                <span className="text-[13px] font-semibold">01. Multi-Montage Waveform Review</span>
              </div>
              <h3 className="text-[19.5px] font-bold text-[#10234B] mt-3 leading-snug">
                Double Banana, Bipolar &amp; Average Reference
              </h3>
              <p className="text-[14.5px] text-[#536A8A] leading-relaxed mt-2">
                Inspect continuous 21-channel and high-density 128-channel EEG recordings with calibrated microvolt gain, artifact attenuation, and synchronous seizure event jumping.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-[#EDF3FA] text-[12.5px] text-[#6683AA] flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>EDF / EDF+ / BDF Support</span>
              <span aria-hidden="true">·</span>
              <span>Synchronized Event Markers</span>
            </div>
          </article>

          <article className="h-full bg-white rounded-[20px] border border-[#D8E4F2] p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5 text-[#2469C9]">
                <Brain className="w-5 h-5 shrink-0" />
                <span className="text-[13px] font-semibold">02. Automated Spike Triage</span>
              </div>
              <h3 className="text-[19.5px] font-bold text-[#10234B] mt-3 leading-snug">
                Focal Discharge &amp; Seizure Prioritization
              </h3>
              <p className="text-[14.5px] text-[#536A8A] leading-relaxed mt-2">
                Surface suspected interictal sharp waves, polyspike-and-wave bursts, and STAT ICU consults for immediate attending neurologist verification.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-[#EDF3FA] text-[12.5px] text-[#6683AA] flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Neurologist Verification</span>
              <span aria-hidden="true">·</span>
              <span>STAT ICU Prioritization</span>
            </div>
          </article>

          <article className="h-full bg-white rounded-[20px] border border-[#D8E4F2] p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5 text-[#2469C9]">
                <FileCheck2 className="w-5 h-5 shrink-0" />
                <span className="text-[13px] font-semibold">03. Structured Patient Records</span>
              </div>
              <h3 className="text-[19.5px] font-bold text-[#10234B] mt-3 leading-snug">
                Unified Cohort &amp; Medication Context
              </h3>
              <p className="text-[14.5px] text-[#536A8A] leading-relaxed mt-2">
                Keep working diagnoses, antiepileptic regimens, prior studies, and standardized clinical summaries directly beside every EEG study.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-[#EDF3FA] text-[12.5px] text-[#6683AA] flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Longitudinal Timeline</span>
              <span aria-hidden="true">·</span>
              <span>Direct Study Linkage</span>
            </div>
          </article>

          <article className="h-full bg-white rounded-[20px] border border-[#D8E4F2] p-6 sm:p-7 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-2.5 text-[#2469C9]">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <span className="text-[13px] font-semibold">04. Immutable Audit &amp; Role Control</span>
              </div>
              <h3 className="text-[19.5px] font-bold text-[#10234B] mt-3 leading-snug">
                End-to-End Clinical Governance
              </h3>
              <p className="text-[14.5px] text-[#536A8A] leading-relaxed mt-2">
                Enforce role-scoped permissions across Neurologists, EEG Technologists, and Administrators with chronological session tracking and operational service telemetry.
              </p>
            </div>
            <div className="mt-6 pt-4 border-t border-[#EDF3FA] text-[12.5px] text-[#6683AA] flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>Protected Session Lifecycle</span>
              <span aria-hidden="true">·</span>
              <span>Tamper-Evident Audit Trail</span>
            </div>
          </article>
        </div>
      </section>

      {/* 4. Workflow Summary */}
      <section id="workflow" className="scroll-mt-[76px] bg-white border-y border-[#D8E4F2] py-14 sm:py-16">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-2 gap-10 items-start">
          <div>
            <p className="text-[12.5px] font-semibold tracking-[0.1em] uppercase text-[#2469C9] mb-2">
              Clinical Workflow
            </p>
            <h2 className="text-[26px] sm:text-[32px] font-bold text-[#10234B] tracking-tight leading-tight">
              Three steps from EDF upload to signed diagnostic report.
            </h2>
            <p className="text-[14.5px] text-[#536A8A] leading-relaxed mt-3 max-w-[520px]">
              Technologists ingest raw recordings cleanly, neural classifiers index candidate events, and neurologists verify and sign off findings inside an auditable clinical session.
            </p>
          </div>

          <div id="governance" className="divide-y divide-[#EAF1F8] border border-[#D8E4F2] rounded-[18px] bg-[#F8FBFE] px-6">
            <div className="py-5 flex items-start gap-4">
              <div className="w-8 h-8 rounded-lg bg-[#EAF2FB] text-[#2469C9] font-bold text-[13px] flex items-center justify-center shrink-0 tabular-nums">
                1
              </div>
              <div>
                <h3 className="text-[15.5px] font-bold text-[#10234B]">Technologist Acquisition &amp; Intake</h3>
                <p className="text-[13.5px] text-[#536A8A] mt-1">
                  Validate EDF/EDF+ headers, clinical indication, and 10-20 channel montage configuration upon upload.
                </p>
              </div>
            </div>

            <div className="py-5 flex items-start gap-4">
              <div className="w-8 h-8 rounded-lg bg-[#EAF2FB] text-[#2469C9] font-bold text-[13px] flex items-center justify-center shrink-0 tabular-nums">
                2
              </div>
              <div>
                <h3 className="text-[15.5px] font-bold text-[#10234B]">Automated Event Screening</h3>
                <p className="text-[13.5px] text-[#536A8A] mt-1">
                  Review timestamped seizure and interictal candidate markers with side-by-side clinician accept/reject triage.
                </p>
              </div>
            </div>

            <div className="py-5 flex items-start gap-4">
              <div className="w-8 h-8 rounded-lg bg-[#EAF2FB] text-[#2469C9] font-bold text-[13px] flex items-center justify-center shrink-0 tabular-nums">
                3
              </div>
              <div>
                <h3 className="text-[15.5px] font-bold text-[#10234B]">Physician Sign-Off &amp; Session Security</h3>
                <p className="text-[13.5px] text-[#536A8A] mt-1">
                  Finalize structured clinical reports under authenticated neurologist credentials with full session termination on sign-out.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. Portal Access Callout */}
      <section id="standards" className="scroll-mt-[76px] max-w-[1280px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="bg-white rounded-[22px] border border-[#D8E4F2] p-7 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-[640px]">
            <div className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#2469C9] mb-2">
              <Lock className="w-4 h-4" />
              <span>Authenticated Clinical Access Required</span>
            </div>
            <h2 className="text-[24px] sm:text-[28px] font-bold text-[#10234B] tracking-tight">
              Access your NeuroVision clinical workspace
            </h2>
            <p className="text-[14.5px] text-[#536A8A] mt-2 leading-relaxed">
              Patient records, EEG studies, diagnostic reports, and system administration consoles are protected and require active clinician authentication.
            </p>
          </div>

          <button
            type="button"
            onClick={onNavigateLogin}
            className="h-[48px] px-6 rounded-[12px] bg-[#2469C9] hover:bg-[#1C5BB4] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_2px_10px_rgba(36,105,201,0.25)] transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start md:self-auto"
          >
            <span>Sign In to Workspace</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </div>
      </section>

      {/* 6. Quiet Footer */}
      <footer className="mt-auto bg-white border-t border-[#D8E4F2]">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-[13px] text-[#6683AA]">
          <div className="flex items-center gap-2.5">
            <Activity className="w-4 h-4 text-[#2469C9]" />
            <span className="font-semibold text-[#10234B]">NeuroVision™ Clinical EEG Platform</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href="#capabilities" className="hover:text-[#10234B] transition-colors">
              Capabilities
            </a>
            <a href="#workflow" className="hover:text-[#10234B] transition-colors">
              Workflow
            </a>
            <button
              type="button"
              onClick={onNavigateLogin}
              className="text-[#2469C9] font-semibold hover:underline cursor-pointer"
            >
              Clinician Sign In
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
