/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  X,
  Play,
  Pause,
  Download,
  FileCheck,
  Share2,
  Sliders,
  Maximize2,
  Activity,
  Layers,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import { StudyRecord } from '../types/dashboard';

interface StudyViewerModalProps {
  study: StudyRecord | null;
  onClose: () => void;
  onSignOff?: (studyId: string) => void;
}

export const StudyViewerModal: React.FC<StudyViewerModalProps> = ({
  study,
  onClose,
  onSignOff,
}) => {
  const [isPlaying, setIsPlaying] = useState(true);
  const [playbackTime, setPlaybackTime] = useState(142.5); // seconds
  const [montage, setMontage] = useState<'bipolar' | 'average' | 'banana'>('banana');
  const [timebase, setTimebase] = useState<'10s' | '15s' | '30s'>('10s');
  const [sensitivity, setSensitivity] = useState<'7uV' | '10uV' | '15uV'>('7uV');
  const [signedOff, setSignedOff] = useState(false);

  useEffect(() => {
    if (!isPlaying) return;
    const interval = setInterval(() => {
      setPlaybackTime((prev) => (prev > 300 ? 0 : prev + 0.2));
    }, 200);
    return () => clearInterval(interval);
  }, [isPlaying]);

  if (!study) return null;

  const channels = [
    { label: 'Fp1 - F7', color: '#2469C9', amplitude: 1.2 },
    { label: 'F7 - T3', color: '#2469C9', amplitude: 1.0 },
    { label: 'T3 - T5', color: '#9870ED', amplitude: 2.2, hasSpike: true }, // Seizure focus channel
    { label: 'T5 - O1', color: '#2469C9', amplitude: 0.9 },
    { label: 'Fp2 - F8', color: '#39C8DD', amplitude: 1.1 },
    { label: 'F8 - T4', color: '#39C8DD', amplitude: 0.95 },
    { label: 'T4 - T6', color: '#39C8DD', amplitude: 1.05 },
    { label: 'T6 - O2', color: '#39C8DD', amplitude: 0.85 },
    { label: 'Fp1 - F3', color: '#2469C9', amplitude: 1.15 },
    { label: 'F3 - C3', color: '#2469C9', amplitude: 1.0 },
    { label: 'C3 - P3', color: '#2469C9', amplitude: 1.2 },
    { label: 'P3 - O1', color: '#2469C9', amplitude: 1.0 },
  ];

  // Generate realistic EEG waveform trace path
  const generateTracePath = (amplitude: number, hasSpike: boolean, seed: number) => {
    const width = 880;
    const height = 36;
    const baseline = height / 2;
    const step = 4;
    const pointsCount = Math.floor(width / step);

    let d = `M 0 ${baseline}`;
    for (let i = 1; i <= pointsCount; i++) {
      const x = i * step;
      const phase = (x / 30) + playbackTime * 2 + seed;
      // Combination of alpha rhythms (8-12Hz) + theta + beta
      let val =
        Math.sin(phase) * 6 * amplitude +
        Math.sin(phase * 2.3) * 3 +
        Math.cos(phase * 0.7) * 2;

      // Inject paroxysmal spike-and-wave burst on the spike focus channel
      if (hasSpike && x > 380 && x < 540) {
        const spikePhase = (x - 380) / 160;
        val += Math.sin(spikePhase * Math.PI * 4) * 16 * Math.sin(spikePhase * Math.PI);
      }

      const y = Math.max(2, Math.min(height - 2, baseline + val));
      d += ` L ${x} ${y.toFixed(1)}`;
    }
    return d;
  };

  const handleSignOff = () => {
    setSignedOff(true);
    if (onSignOff) onSignOff(study.id);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-900/60 backdrop-blur-xs select-none">
      <div className="bg-white rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl border border-[#D8E4F2] overflow-hidden animate-in zoom-in-95 duration-150">
        {/* Top Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-[#D8E4F2] flex flex-wrap items-center justify-between gap-3 bg-[#F8FAFD]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#2469C9] flex items-center justify-center text-white shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[17px] sm:text-[18px] font-bold text-[#10234B]">
                  Study Viewer: {study.id}
                </h2>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#EAF2FB] text-[#2469C9]">
                  {study.status}
                </span>
                {study.aiFindings && study.aiFindings !== '—' && (
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF3E5] text-[#D97706]">
                    AI: {study.aiFindings}
                  </span>
                )}
              </div>
              <p className="text-[12px] text-[#536A8A]">
                Patient: <span className="font-semibold text-[#10234B]">{study.patientName}</span> ({study.patientGender}, {study.patientAge}y) · Recorded {study.studyDate} · {study.duration}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSignOff}
              disabled={signedOff}
              className={`px-3.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-1.5 transition-colors ${
                signedOff
                  ? 'bg-[#EBF9F1] text-[#16A34A] border border-[#16A34A]/30'
                  : 'bg-[#2469C9] text-white hover:bg-[#1853A3]'
              }`}
            >
              <FileCheck className="w-4 h-4" />
              <span>{signedOff ? 'Clinician Verified' : 'Sign Off Study'}</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-[#7890AD] hover:bg-[#EAF1F8] hover:text-[#10234B] transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toolbar Controls */}
        <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-[#EAF1F8] flex flex-wrap items-center justify-between gap-3 text-[12px]">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsPlaying(!isPlaying)}
              className="p-2 rounded-lg bg-[#EAF2FB] text-[#2469C9] hover:bg-[#DCEBFA] font-medium flex items-center gap-1"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <div className="text-[#536A8A] font-medium tabular-nums pl-1">
              Time: {Math.floor(playbackTime / 60)}:{(playbackTime % 60).toFixed(1).padStart(4, '0')} / 24:00:00
            </div>
          </div>

          {/* Clinical Filters & Montage */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 bg-[#F2F7FD] p-1 rounded-lg border border-[#D8E4F2]">
              <span className="text-[#7890AD] px-1 font-semibold text-[11px]">MONTAGE:</span>
              <button
                onClick={() => setMontage('banana')}
                className={`px-2 py-0.5 rounded font-medium ${
                  montage === 'banana' ? 'bg-white shadow-xs text-[#2469C9]' : 'text-[#536A8A]'
                }`}
              >
                Banana (AP)
              </button>
              <button
                onClick={() => setMontage('bipolar')}
                className={`px-2 py-0.5 rounded font-medium ${
                  montage === 'bipolar' ? 'bg-white shadow-xs text-[#2469C9]' : 'text-[#536A8A]'
                }`}
              >
                Longitudinal
              </button>
              <button
                onClick={() => setMontage('average')}
                className={`px-2 py-0.5 rounded font-medium ${
                  montage === 'average' ? 'bg-white shadow-xs text-[#2469C9]' : 'text-[#536A8A]'
                }`}
              >
                Avg Ref
              </button>
            </div>

            <div className="flex items-center gap-1 bg-[#F2F7FD] p-1 rounded-lg border border-[#D8E4F2]">
              <span className="text-[#7890AD] px-1 font-semibold text-[11px]">GAIN:</span>
              {(['7uV', '10uV', '15uV'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setSensitivity(s)}
                  className={`px-2 py-0.5 rounded font-medium ${
                    sensitivity === s ? 'bg-white shadow-xs text-[#2469C9]' : 'text-[#536A8A]'
                  }`}
                >
                  {s}/mm
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-[#F2F7FD] p-1 rounded-lg border border-[#D8E4F2]">
              <span className="text-[#7890AD] px-1 font-semibold text-[11px]">TIMEBASE:</span>
              {(['10s', '15s', '30s'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTimebase(t)}
                  className={`px-2 py-0.5 rounded font-medium ${
                    timebase === t ? 'bg-white shadow-xs text-[#2469C9]' : 'text-[#536A8A]'
                  }`}
                >
                  {t}/pg
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Waveform Workspace Canvas */}
        <div className="flex-1 bg-[#FAFCFF] p-3 sm:p-4 overflow-y-auto min-h-[380px] max-h-[520px]">
          <div className="overflow-x-auto">
            <div className="relative min-w-[680px] border border-[#D8E4F2] rounded-xl bg-white p-3 shadow-xs">
              {/* Trace-aligned overlay container (excludes 72px label + 12px gap + 12px padding = 96px left, 12px right) */}
              <div className="absolute left-[96px] right-[12px] top-[12px] bottom-[12px] pointer-events-none">
                {/* Background Time Gridlines (every 1 second) */}
                <div className="absolute inset-0 flex">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div
                      key={i}
                      className="flex-1 border-r border-[#EDF3FA] h-full last:border-r-0"
                    />
                  ))}
                </div>

                {/* AI Highlight Flag overlay aligned strictly to SVG x=380..540 out of 880 */}
                <div
                  className="absolute top-0 bottom-0 bg-[#9870ED]/10 border-x border-[#9870ED]/40 z-10 flex flex-col justify-between p-1.5"
                  style={{ left: '43.18%', width: '18.18%' }}
                >
                  <span className="bg-[#9870ED] text-white text-[10px] font-bold px-1.5 py-0.5 rounded-sm self-start whitespace-nowrap">
                    AI Spike Event 94.2% Conf
                  </span>
                  <span className="text-[10px] font-semibold text-[#9870ED] self-end whitespace-nowrap">
                    T3-T5 Sharp Wave
                  </span>
                </div>
              </div>

              {/* Channels Trace Stack */}
              <div className="space-y-1 relative z-20">
                {channels.map((ch, idx) => (
                  <div key={ch.label} className="flex items-center gap-3">
                    <div className="w-[72px] shrink-0 text-right text-[11px] font-bold font-mono text-[#536A8A]">
                      {ch.label}
                    </div>
                    <div className="flex-1 h-[36px] relative overflow-hidden bg-white/50 rounded">
                      <svg
                        className="w-full h-full"
                        viewBox="0 0 880 36"
                        preserveAspectRatio="none"
                      >
                        <path
                          d={generateTracePath(ch.amplitude, !!ch.hasSpike, idx)}
                          fill="none"
                          stroke={ch.hasSpike ? '#7C3AED' : '#1E4275'}
                          strokeWidth={ch.hasSpike ? '1.8' : '1.3'}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* AI Clinical Findings Summary Card */}
          <div className="mt-4 p-4 rounded-xl bg-[#F2F7FD] border border-[#D8E4F2] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-[#2469C9] shrink-0 mt-0.5" />
              <div>
                <h4 className="text-[14px] font-bold text-[#10234B]">
                  AI Automated Analysis Summary
                </h4>
                <p className="text-[12px] text-[#536A8A] mt-0.5">
                  Indication: {study.indication}
                </p>
                <div className="flex flex-wrap gap-2 mt-1.5 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-white font-medium text-[#10234B] border border-[#D8E4F2]">
                    Sampling: {study.samplingRate}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white font-medium text-[#10234B] border border-[#D8E4F2]">
                    Channels: {study.channels} ch
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white font-medium text-[#10234B] border border-[#D8E4F2]">
                    Technician: {study.technician}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button className="px-3 py-1.5 rounded-lg border border-[#D8E4F2] bg-white text-[12px] font-medium text-[#10234B] hover:bg-[#F8FAFD] flex items-center gap-1.5">
                <Download className="w-3.5 h-3.5" />
                <span>Export EDF+</span>
              </button>
              <button className="px-3 py-1.5 rounded-lg border border-[#D8E4F2] bg-white text-[12px] font-medium text-[#10234B] hover:bg-[#F8FAFD] flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Case</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
