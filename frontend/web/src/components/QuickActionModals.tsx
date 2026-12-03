/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  X,
  Upload,
  Plus,
  UserPlus,
  FileText,
  CheckCircle2,
  AlertCircle,
  FileCheck2,
  Calendar,
  Layers,
} from 'lucide-react';
import { StudyRecord } from '../types/dashboard';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (msg: string) => void;
}

export const UploadRecordingModal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [patientId, setPatientId] = useState('P-8831 (Kavita Rao, F 42)');

  if (!isOpen) return null;

  const handleUpload = () => {
    setIsProcessing(true);
    setTimeout(() => {
      setIsProcessing(false);
      if (onSuccess) onSuccess('EEG recording uploaded successfully and queued for AI analysis.');
      onClose();
    }, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#D8E4F2] animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[#D8E4F2]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EAF2FB] text-[#2469C9] flex items-center justify-center">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-[17px] font-bold text-[#10234B]">Upload EEG Recording</h3>
              <p className="text-[12px] text-[#536A8A]">Accepts European Data Format (EDF, EDF+, BDF)</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-[#7890AD] hover:bg-[#F2F7FD]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-4 space-y-4">
          <div>
            <label className="block text-[12px] font-semibold text-[#10234B] mb-1">
              Select Patient Record
            </label>
            <select
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="w-full h-10 px-3 bg-[#F4F8FD] border border-[#D8E4F2] rounded-xl text-[13px] text-[#10234B] focus:outline-none focus:border-[#2469C9]"
            >
              <option>P-8831 (Kavita Rao, F 42)</option>
              <option>P-7721 (Vikram Seth, M 55)</option>
              <option>P-9942 (Ananya Roy, F 19)</option>
            </select>
          </div>

          {/* Drag & Drop Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              setSelectedFile('patient_eeg_raw_24h.edf');
            }}
            onClick={() => setSelectedFile('patient_eeg_raw_24h.edf')}
            className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
              dragActive
                ? 'border-[#2469C9] bg-[#EAF2FB]'
                : selectedFile
                ? 'border-[#16A34A] bg-[#EBF9F1]'
                : 'border-[#CBD5E1] bg-[#F8FAFD] hover:bg-[#F2F7FD]'
            }`}
          >
            <div className="w-12 h-12 rounded-full bg-white shadow-xs border border-[#D8E4F2] mx-auto flex items-center justify-center text-[#2469C9] mb-2">
              <Upload className="w-6 h-6" />
            </div>
            {selectedFile ? (
              <div>
                <p className="text-[13px] font-bold text-[#16A34A]">{selectedFile}</p>
                <p className="text-[11px] text-[#536A8A]">182.4 MB · 24-channel 10-20 Standard · Ready</p>
              </div>
            ) : (
              <div>
                <p className="text-[13px] font-semibold text-[#10234B]">
                  Click to browse or drag and drop EEG file
                </p>
                <p className="text-[11px] text-[#7890AD] mt-0.5">
                  EDF, EDF+, BDF up to 2 GB per continuous study
                </p>
              </div>
            )}
          </div>
        </div>

        <div className="pt-2 flex justify-end gap-2.5">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-[#D8E4F2] text-[#536A8A] text-[13px] font-medium rounded-xl hover:bg-[#F8FAFD]"
          >
            Cancel
          </button>
          <button
            onClick={handleUpload}
            disabled={!selectedFile || isProcessing}
            className="px-5 py-2 bg-[#2469C9] text-white text-[13px] font-semibold rounded-xl hover:bg-[#1853A3] transition-colors disabled:opacity-50"
          >
            {isProcessing ? 'Validating Montage...' : 'Start AI Analysis'}
          </button>
        </div>
      </div>
    </div>
  );
};

export const CreateStudyModal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [patientName, setPatientName] = useState('');
  const [gender, setGender] = useState('M');
  const [age, setAge] = useState('');
  const [indication, setIndication] = useState('Suspected focal onset epilepsy');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (onSuccess) onSuccess(`New clinical study created for ${patientName || 'New Patient'}.`);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-[#D8E4F2] animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[#D8E4F2]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EAF2FB] text-[#2469C9] flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-[17px] font-bold text-[#10234B]">Create New Study</h3>
              <p className="text-[12px] text-[#536A8A]">Register patient EEG recording session</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-[#7890AD] hover:bg-[#F2F7FD]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="py-4 space-y-3.5">
          <div>
            <label className="block text-[12px] font-semibold text-[#10234B] mb-1">
              Patient Full Name
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Rohini Deshmukh"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              className="w-full h-10 px-3 bg-[#F4F8FD] border border-[#D8E4F2] rounded-xl text-[13px] text-[#10234B] focus:outline-none focus:border-[#2469C9]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-semibold text-[#10234B] mb-1">
                Age
              </label>
              <input
                type="number"
                required
                placeholder="Years"
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="w-full h-10 px-3 bg-[#F4F8FD] border border-[#D8E4F2] rounded-xl text-[13px] text-[#10234B] focus:outline-none focus:border-[#2469C9]"
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-[#10234B] mb-1">
                Gender
              </label>
              <select
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                className="w-full h-10 px-3 bg-[#F4F8FD] border border-[#D8E4F2] rounded-xl text-[13px] text-[#10234B] focus:outline-none focus:border-[#2469C9]"
              >
                <option value="M">Male (M)</option>
                <option value="F">Female (F)</option>
                <option value="Other">Other</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#10234B] mb-1">
              Clinical Indication / Diagnostic Question
            </label>
            <input
              type="text"
              value={indication}
              onChange={(e) => setIndication(e.target.value)}
              className="w-full h-10 px-3 bg-[#F4F8FD] border border-[#D8E4F2] rounded-xl text-[13px] text-[#10234B] focus:outline-none focus:border-[#2469C9]"
            />
          </div>

          <div className="pt-2 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-[#D8E4F2] text-[#536A8A] text-[13px] font-medium rounded-xl hover:bg-[#F8FAFD]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-[#2469C9] text-white text-[13px] font-semibold rounded-xl hover:bg-[#1853A3] transition-colors"
            >
              Create Study Session
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const DraftReportModal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [selectedStudy, setSelectedStudy] = useState('NV-1246 (Arun Das, M 46)');
  const [findingsText, setFindingsText] = useState(
    'Posterior dominant rhythm is 9.5 Hz alpha rhythm, reactive to eye opening. Frequent bilateral frontotemporal sharp waves and spike-and-slow wave complexes noted during hyperventilation. No electrographic seizure observed.'
  );

  if (!isOpen) return null;

  const handleSave = () => {
    if (onSuccess) onSuccess('Clinical EEG report finalized and forwarded to referring physician.');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs select-none">
      <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-[#D8E4F2] animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-3 border-b border-[#D8E4F2]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#EAF2FB] text-[#2469C9] flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-[17px] font-bold text-[#10234B]">Draft Clinical Report</h3>
              <p className="text-[12px] text-[#536A8A]">AI-Assisted Electroencephalography Diagnostic Report</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-[#7890AD] hover:bg-[#F2F7FD]">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="py-4 space-y-3.5">
          <div>
            <label className="block text-[12px] font-semibold text-[#10234B] mb-1">
              Select Study for Final Report
            </label>
            <select
              value={selectedStudy}
              onChange={(e) => setSelectedStudy(e.target.value)}
              className="w-full h-10 px-3 bg-[#F4F8FD] border border-[#D8E4F2] rounded-xl text-[13px] text-[#10234B] focus:outline-none focus:border-[#2469C9]"
            >
              <option>NV-1246 (Arun Das, M 46) — Interictal Activity</option>
              <option>NV-1247 (Meera Nair, F 28) — Suspected Seizure</option>
              <option>NV-1245 (Leela Menon, F 37) — Completed</option>
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#10234B] mb-1">
              Electrophysiological Impression & Summary
            </label>
            <textarea
              rows={4}
              value={findingsText}
              onChange={(e) => setFindingsText(e.target.value)}
              className="w-full p-3 bg-[#F4F8FD] border border-[#D8E4F2] rounded-xl text-[13px] text-[#10234B] focus:outline-none focus:border-[#2469C9] leading-relaxed"
            />
          </div>

          <div className="p-3 bg-[#EAF2FB] rounded-xl text-[12px] text-[#2469C9] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Digital signature will be affixed as: Dr. Arjun Mehta, MD (Neurologist)</span>
          </div>
        </div>

        <div className="pt-2 flex justify-end gap-2.5">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-[#D8E4F2] text-[#536A8A] text-[13px] font-medium rounded-xl hover:bg-[#F8FAFD]"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-5 py-2 bg-[#2469C9] text-white text-[13px] font-semibold rounded-xl hover:bg-[#1853A3] transition-colors"
          >
            Sign & Publish Report
          </button>
        </div>
      </div>
    </div>
  );
};
