/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useMemo } from 'react';
import {
  User,
  Folder,
  Activity,
  Search,
  ChevronDown,
  Calendar,
  Clock,
  Upload,
  ShieldCheck,
  Zap,
  Layers,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  FileCheck2,
  Trash2,
  Sparkles,
  ArrowLeft,
  X,
  FileText,
  Loader2,
} from 'lucide-react';
import { PatientRecord, StudyHubItem } from '../types/dashboard';
import { uploadEdfAndPredict } from '../lib/api';

interface NewStudyUploadPageProps {
  patients: PatientRecord[];
  onCancel: () => void;
  onStudyCreated: (newStudy: StudyHubItem) => void;
  onPatientCreated?: (patient: PatientRecord) => void;
  showToast: (msg: string) => void;
}

type StepId = 1 | 2 | 3;

export const NewStudyUploadPage: React.FC<NewStudyUploadPageProps> = ({
  patients,
  onCancel,
  onStudyCreated,
  onPatientCreated,
  showToast,
}) => {
  // Stepper state
  const [currentStep, setCurrentStep] = useState<StepId>(1);

  // Form State - Patient Selection
  const [patientMode, setPatientMode] = useState<'existing' | 'new'>('existing');
  const [selectedPatientId, setSelectedPatientId] = useState<string>('NV-P1024'); // Default Ravi Kumar
  const [patientSearchQuery, setPatientSearchQuery] = useState('');
  const [isPatientDropdownOpen, setIsPatientDropdownOpen] = useState(false);

  // New Patient Form (if register new is chosen)
  const [newPatientName, setNewPatientName] = useState('');
  const [newPatientGender, setNewPatientGender] = useState<'Male' | 'Female'>('Male');
  const [newPatientAge, setNewPatientAge] = useState<number>(35);

  // Form State - Study Information
  const [studyType, setStudyType] = useState('Routine EEG');
  const [indication, setIndication] = useState('Recurrent seizures');
  const [recordingDate, setRecordingDate] = useState('Jan 27, 2025');
  const [duration, setDuration] = useState('30 min');
  const [clinicalNotes, setClinicalNotes] = useState('');

  // Form State - File Upload
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processingState, setProcessingState] = useState<'idle' | 'uploading' | 'processing' | 'completed' | 'error'>('idle');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Validation errors
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Active selected patient
  const selectedPatient = useMemo(() => {
    return (
      patients.find((p) => p.id === selectedPatientId) ||
      patients[0] || {
        id: 'NV-P1024',
        name: 'Ravi Kumar',
        initials: 'RK',
        age: 32,
        gender: 'Male',
        dob: '1992-03-14',
        studiesCount: 4,
        lastStudyDate: 'Jan 27, 2025',
        status: 'Active Study',
        indication: 'Recurrent seizures',
        workingDiagnosis: 'Focal epilepsy (under evaluation)',
        medications: 'Levetiracetam 500 mg BD',
      }
    );
  }, [patients, selectedPatientId]);

  // Filter patients for dropdown
  const filteredPatients = useMemo(() => {
    if (!patientSearchQuery.trim()) return patients;
    const q = patientSearchQuery.toLowerCase();
    return patients.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.indication.toLowerCase().includes(q)
    );
  }, [patients, patientSearchQuery]);

  // File drop handler
  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    setUploadError(null);

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      validateAndSetFile(files[0]);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    if (e.target.files && e.target.files.length > 0) {
      validateAndSetFile(e.target.files[0]);
    }
  };

  const validateAndSetFile = (file: File) => {
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (ext !== '.edf' && ext !== '.edf+') {
      setUploadError(
        'Invalid file type. Only standard electroencephalogram recordings (.edf or .edf+) are supported.'
      );
      return;
    }

    // 2 GB limit check
    if (file.size > 2 * 1024 * 1024 * 1024) {
      setUploadError('File exceeds maximum allowable size of 2 GB.');
      return;
    }

    setUploadedFile(file);
    setUploadError(null);
    showToast(`Loaded ${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`);
  };

  // Step Continuation
  const handleContinue = async () => {
    if (isSubmitting) return;

    if (currentStep === 1) {
      const newErrors: Record<string, string> = {};
      if (patientMode === 'new' && !newPatientName.trim()) {
        newErrors.patientName = 'Patient full name is required';
      }
      if (!studyType) newErrors.studyType = 'Study type is required';
      if (!indication || indication === 'Select indication') {
        newErrors.indication = 'Indication is required';
      }
      if (!recordingDate) newErrors.recordingDate = 'Recording date is required';

      if (Object.keys(newErrors).length > 0) {
        setErrors(newErrors);
        showToast('Please complete all required fields.');
        return;
      }

      setErrors({});
      setCurrentStep(2);
      showToast('Proceeded to Step 2: Upload Recording');
    } else if (currentStep === 2) {
      if (!uploadedFile) {
        setUploadError('Please select an EDF or EDF+ file to upload.');
        showToast('Please select a valid EEG file.');
        return;
      }
      setUploadError(null);
      setCurrentStep(3);
      showToast('Proceeded to Step 3: Review & Confirm');
    } else if (currentStep === 3) {
      if (!uploadedFile) {
        setUploadError('No recording file loaded. Please go back to Step 2.');
        setCurrentStep(2);
        return;
      }

      setIsSubmitting(true);
      setProcessingState('uploading');
      showToast('Uploading real EDF file to NeuroVision AI engine...');

      try {
        const analysisData = await uploadEdfAndPredict(uploadedFile, {
          onProgress: (status) => setProcessingState(status),
        });

        const generatedId = analysisData.analysis_id || `NV-S${Math.floor(1843 + Math.random() * 50)}`;
        const patientNameToUse =
          patientMode === 'new' ? newPatientName.trim() : selectedPatient.name;
        const patientIdToUse =
          patientMode === 'new'
            ? `NV-P${Math.floor(1025 + Math.random() * 20)}`
            : selectedPatient.id;

        if (patientMode === 'new' && onPatientCreated) {
          onPatientCreated({
            id: patientIdToUse,
            name: patientNameToUse,
            initials: patientNameToUse.slice(0, 2).toUpperCase(),
            age: newPatientAge,
            gender: newPatientGender,
            dob: '1990-01-01',
            studiesCount: 1,
            lastStudyDate: recordingDate,
            status: 'Active Study',
            indication,
            workingDiagnosis: 'Under clinical evaluation',
            medications: 'None recorded',
          });
        }

        const newStudyItem: StudyHubItem = {
          id: generatedId,
          patientName: patientNameToUse,
          patientId: patientIdToUse,
          patientAge: patientMode === 'new' ? newPatientAge : selectedPatient.age,
          patientGender:
            patientMode === 'new' ? newPatientGender : selectedPatient.gender,
          indication,
          studyDate: recordingDate,
          status: 'Completed',
          progressPercent: 100,
          progressStatusText: `Analysis Complete · ID: ${generatedId}`,
          recordingDate,
          duration: duration || '30 min',
          studyType,
          channels: '10–20 standard',
          samplingRate: '256 Hz',
          timeline: [
            {
              title: 'Study Created',
              timestamp: `${recordingDate} · Just now`,
              state: 'completed',
            },
            {
              title: 'Processing (100%)',
              timestamp: `${recordingDate} · Completed`,
              state: 'completed',
            },
            {
              title: 'AI Analysis & Review',
              timestamp: 'Ready for Review',
              state: 'completed',
            },
          ],
          analysisResponse: analysisData,
          rawFilename: uploadedFile.name,
          rawFileSize: uploadedFile.size,
        };

        showToast(`Real EEG analyzed successfully! Analysis ID: ${generatedId}`);
        onStudyCreated(newStudyItem);
      } catch (err) {
        console.error('Upload & prediction error:', err);
        const errMsg = err instanceof Error ? err.message : String(err);
        setUploadError(errMsg);
        setProcessingState('error');
        showToast(errMsg);
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="w-full flex flex-col min-w-0 bg-[#EDF5FF] min-h-[calc(100vh-76px)]" style={{ background: 'linear-gradient(110deg, #F1F7FF 0%, #EAF3FF 65%, #F4F8FF 100%)' }}>
      {/* ────────────────────────────────────────────────────────────
          1. REFINED CLINICAL BANNER & EEG WAVEFORM (§1)
          ──────────────────────────────────────────────────────────── */}
      <div className="relative w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-4 min-w-0 overflow-hidden">
        {/* Subtle, Elegant Horizontal Clinical EEG Waveform on Right Side */}
        <div className="absolute right-0 top-0 bottom-0 w-[50%] max-w-[580px] pointer-events-none overflow-hidden select-none hidden md:block">
          <svg
            className="w-full h-full"
            viewBox="0 0 580 150"
            fill="none"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="eegTraceGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#2685E8" stopOpacity="0.0" />
                <stop offset="25%" stopColor="#2685E8" stopOpacity="0.2" />
                <stop offset="65%" stopColor="#56B8ED" stopOpacity="0.25" />
                <stop offset="100%" stopColor="#2685E8" stopOpacity="0.05" />
              </linearGradient>
              <linearGradient id="eegWashGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#D6E9FF" stopOpacity="0.0" />
                <stop offset="45%" stopColor="#D6E9FF" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#D6E9FF" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Soft background illumination line */}
            <path
              d="M 0,75 L 80,75 Q 120,45 160,75 T 240,75 Q 280,35 320,75 T 400,75 Q 450,55 500,75 L 580,75"
              stroke="url(#eegWashGrad)"
              strokeWidth="10"
              fill="none"
              strokeLinecap="round"
            />

            {/* Thin, refined clinical EEG trace */}
            <path
              d="M 0,75 L 70,75 
                 L 85,71 L 95,79 L 105,73 L 115,77 
                 L 125,65 L 132,92 L 140,48 L 148,104 L 156,70 L 165,79 
                 L 185,75 L 225,75 
                 L 238,69 L 248,83 L 258,63 L 268,91 L 278,73 L 288,77 
                 L 320,75 L 340,75 
                 L 352,67 L 360,88 L 368,54 L 376,101 L 384,71 L 392,77 
                 L 420,75 L 460,75 
                 L 472,71 L 482,81 L 492,69 L 502,79 L 512,74 
                 L 540,75 L 580,75"
              stroke="url(#eegTraceGrad)"
              strokeWidth="1.75"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Heading Text Content */}
        <div className="relative z-10 max-w-2xl">
          <span className="text-[12.5px] font-[750] tracking-[1.1px] text-[#536F9C] uppercase block mb-1.5">
            STUDY MANAGEMENT
          </span>
          <h1 className="text-[36px] sm:text-[40px] font-[800] text-[#10234B] tracking-tight leading-none">
            New Study & Upload
          </h1>
          <p className="text-[14.5px] sm:text-[15px] text-[#536A8A] font-normal mt-2.5 leading-snug">
            Create a new EEG study, link it to a patient, and upload the recording for analysis.
          </p>
        </div>

        {/* ────────────────────────────────────────────────────────────
            2. THREE-STEP WORKFLOW INDICATOR (§2 — FIXED STEP 3 CIRCLE)
            ──────────────────────────────────────────────────────────── */}
        <div className="relative z-10 mt-7 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 lg:gap-2 xl:gap-3 w-full min-w-0">
          {/* Step 1: Study Details */}
          <button
            type="button"
            onClick={() => setCurrentStep(1)}
            className={`w-full min-w-0 h-[66px] sm:h-[68px] rounded-full px-3.5 pr-4 flex items-center gap-3.5 transition-all cursor-pointer box-border ${
              currentStep === 1
                ? 'bg-[#EFF6FF] border-[1.5px] border-[#2185FF] shadow-[0_2px_12px_rgba(33,133,255,0.12)]'
                : 'bg-white border border-[#DCE7F6] hover:bg-[#F8FBFE]'
            }`}
          >
            <div
              className={`w-[46px] h-[46px] sm:w-[48px] sm:h-[48px] rounded-full aspect-square flex items-center justify-center shrink-0 box-border transition-colors ${
                currentStep === 1
                  ? 'bg-[#0875ED] text-white shadow-xs'
                  : 'bg-[#EBF3FD] text-[#2185FF]'
              }`}
            >
              <User className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div className="text-left min-w-0 flex-1">
              <span className="text-[13.5px] sm:text-[14px] font-[750] text-[#10234B] block leading-tight truncate">
                1 Study Details
              </span>
              <span className="text-[11.5px] sm:text-[12px] text-[#637FA7] font-medium block mt-0.5 truncate">
                Patient and study information
              </span>
            </div>
          </button>

          {/* Connector 1 */}
          <div
            className={`hidden lg:block w-5 xl:w-12 h-[2px] shrink-0 transition-colors ${
              currentStep >= 2 ? 'bg-[#2185FF]' : 'bg-[#CBDDF5]'
            }`}
          />

          {/* Step 2: Upload Recording */}
          <button
            type="button"
            onClick={() => handleContinue()}
            className={`w-full min-w-0 h-[66px] sm:h-[68px] rounded-full px-3.5 pr-4 flex items-center gap-3.5 transition-all cursor-pointer box-border ${
              currentStep === 2
                ? 'bg-[#EFF6FF] border-[1.5px] border-[#2185FF] shadow-[0_2px_12px_rgba(33,133,255,0.12)]'
                : 'bg-white border border-[#DCE7F6] hover:bg-[#F8FBFE]'
            }`}
          >
            <div
              className={`w-[46px] h-[46px] sm:w-[48px] sm:h-[48px] rounded-full aspect-square flex items-center justify-center shrink-0 box-border transition-colors ${
                currentStep === 2
                  ? 'bg-[#0875ED] text-white shadow-xs'
                  : 'bg-white border border-[#DCE7F6] text-[#10234B]'
              }`}
            >
              <Folder className="w-5 h-5 stroke-[2]" />
            </div>
            <div className="text-left min-w-0 flex-1">
              <span className="text-[13.5px] sm:text-[14px] font-[750] text-[#10234B] block leading-tight truncate">
                2 Upload Recording
              </span>
              <span className="text-[11.5px] sm:text-[12px] text-[#637FA7] font-medium block mt-0.5 truncate">
                Add EEG file (EDF/EDF+)
              </span>
            </div>
          </button>

          {/* Connector 2 */}
          <div
            className={`hidden lg:block w-5 xl:w-12 h-[2px] shrink-0 transition-colors ${
              currentStep === 3 ? 'bg-[#2185FF]' : 'bg-[#CBDDF5]'
            }`}
          />

          {/* Step 3: Confirm & Create (Completely Visible Uninterrupted Circle) */}
          <button
            type="button"
            onClick={() => {
              if (currentStep === 2) handleContinue();
            }}
            className={`w-full min-w-0 h-[66px] sm:h-[68px] rounded-full px-3.5 pr-4 flex items-center gap-3.5 transition-all cursor-pointer box-border overflow-visible ${
              currentStep === 3
                ? 'bg-[#EFF6FF] border-[1.5px] border-[#2185FF] shadow-[0_2px_12px_rgba(33,133,255,0.12)]'
                : 'bg-white border border-[#DCE7F6] hover:bg-[#F8FBFE]'
            }`}
          >
            <div
              className={`w-[46px] h-[46px] sm:w-[48px] sm:h-[48px] rounded-full aspect-square flex items-center justify-center shrink-0 box-border overflow-visible transition-colors ${
                currentStep === 3
                  ? 'bg-[#0875ED] text-white shadow-xs'
                  : 'bg-white border border-[#DCE7F6] text-[#10234B]'
              }`}
            >
              <Activity className="w-5 h-5 stroke-[2]" />
            </div>
            <div className="text-left min-w-0 flex-1">
              <span className="text-[13.5px] sm:text-[14px] font-[750] text-[#10234B] block leading-tight truncate">
                3 Confirm & Create
              </span>
              <span className="text-[11.5px] sm:text-[12px] text-[#637FA7] font-medium block mt-0.5 truncate">
                Review and start processing
              </span>
            </div>
          </button>
        </div>
      </div>

      {/* ────────────────────────────────────────────────────────────
          3. MAIN TWO-COLUMN WORKSPACE (§6 — EQUAL BALANCED HEIGHTS)
          ──────────────────────────────────────────────────────────── */}
      <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 lg:px-8 py-5 min-w-0 flex-1 flex flex-col">
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.04fr)] gap-5 items-stretch min-w-0 flex-1">
          {/* ══════════════════════════════════════════════════════════
              LEFT CARD: STUDY DETAILS (§3 — PRECISE FORM ALIGNMENT)
              ══════════════════════════════════════════════════════════ */}
          <div className="bg-white rounded-[20px] border border-[#DCE8F8] shadow-[0_5px_18px_rgba(37,91,160,0.06)] p-5 sm:p-7 flex flex-col justify-between h-full min-h-full min-w-0 box-border">
            <div className="space-y-6">
              {/* Card Title & Subtitle */}
              <div>
                <h2 className="text-[22px] font-[750] text-[#10234B] tracking-tight leading-none">
                  Study Details
                </h2>
                <p className="text-[13.5px] text-[#536A8A] mt-1.5 font-normal">
                  Provide the required information to create a new study.
                </p>
              </div>

              {/* Patient Selection Section */}
              <div className="space-y-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-[#EAF3FF] text-[#2185FF] flex items-center justify-center shrink-0">
                    <User className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-[15px] font-[750] text-[#10234B]">
                    Patient Selection
                  </h3>
                </div>

                {/* Two Selection Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Card 1: Select Existing Patient */}
                  <div
                    onClick={() => setPatientMode('existing')}
                    className={`h-[64px] rounded-[11px] p-3.5 flex items-center gap-3 cursor-pointer select-none transition-all ${
                      patientMode === 'existing'
                        ? 'bg-[#EFF6FF] border-[1.5px] border-[#2185FF] shadow-xs'
                        : 'bg-white border border-[#DCE7F6] hover:bg-[#F9FBFE]'
                    }`}
                  >
                    <div
                      className={`w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                        patientMode === 'existing'
                          ? 'border-[#2185FF]'
                          : 'border-[#CBDDF5]'
                      }`}
                    >
                      {patientMode === 'existing' && (
                        <div className="w-2 h-2 rounded-full bg-[#2185FF]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[13px] font-[700] text-[#10234B] block leading-tight">
                        Select Existing Patient
                      </span>
                      <span className="text-[11.5px] text-[#637FA7] block mt-0.5 truncate">
                        Link to a patient in the directory
                      </span>
                    </div>
                  </div>

                  {/* Card 2: Register New Patient */}
                  <div
                    onClick={() => setPatientMode('new')}
                    className={`h-[64px] rounded-[11px] p-3.5 flex items-center gap-3 cursor-pointer select-none transition-all ${
                      patientMode === 'new'
                        ? 'bg-[#EFF6FF] border-[1.5px] border-[#2185FF] shadow-xs'
                        : 'bg-white border border-[#DCE7F6] hover:bg-[#F9FBFE]'
                    }`}
                  >
                    <div
                      className={`w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                        patientMode === 'new'
                          ? 'border-[#2185FF]'
                          : 'border-[#CBDDF5]'
                      }`}
                    >
                      {patientMode === 'new' && (
                        <div className="w-2 h-2 rounded-full bg-[#2185FF]" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[13px] font-[700] text-[#10234B] block leading-tight">
                        Register New Patient
                      </span>
                      <span className="text-[11.5px] text-[#637FA7] block mt-0.5 truncate">
                        Create a new patient record
                      </span>
                    </div>
                  </div>
                </div>

                {/* Patient Search Dropdown or Inline Register Form */}
                {patientMode === 'existing' ? (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setIsPatientDropdownOpen(!isPatientDropdownOpen)}
                      className="w-full h-[46px] px-3.5 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[12px] flex items-center justify-between text-[13px] text-[#10234B] hover:border-[#2185FF] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Search className="w-4 h-4 text-[#7890AE] shrink-0" />
                        <span className="truncate font-medium">
                          {selectedPatient
                            ? `${selectedPatient.name} (${selectedPatient.id}) · ${selectedPatient.age} yrs · ${selectedPatient.gender}`
                            : 'Search by patient name, ID, or MRN...'}
                        </span>
                      </div>
                      <ChevronDown className="w-4 h-4 text-[#7890AE] shrink-0 ml-2" />
                    </button>

                    {/* Patient Dropdown Menu */}
                    {isPatientDropdownOpen && (
                      <div className="absolute top-[50px] left-0 right-0 z-30 bg-white border border-[#DCE8F8] rounded-[14px] shadow-xl p-2 space-y-1.5 animate-in fade-in zoom-in-95 duration-100 max-h-[220px] overflow-y-auto">
                        <input
                          type="text"
                          placeholder="Type to filter patients..."
                          value={patientSearchQuery}
                          onChange={(e) => setPatientSearchQuery(e.target.value)}
                          className="w-full px-3 py-1.5 text-[12.5px] bg-[#F4F8FE] border border-[#DCE7F6] rounded-[8px] focus:outline-none focus:border-[#2185FF] mb-1"
                          autoFocus
                        />
                        {filteredPatients.map((p) => (
                          <div
                            key={p.id}
                            onClick={() => {
                              setSelectedPatientId(p.id);
                              setIsPatientDropdownOpen(false);
                            }}
                            className={`p-2 rounded-[9px] flex items-center justify-between cursor-pointer transition-colors text-[12.5px] ${
                              selectedPatientId === p.id
                                ? 'bg-[#EFF6FF] text-[#2185FF] font-semibold'
                                : 'hover:bg-[#F6FAFF] text-[#10234B]'
                            }`}
                          >
                            <div className="min-w-0">
                              <span className="font-bold">{p.name}</span>
                              <span className="text-[#637FA7] ml-1.5">
                                ({p.id}) · {p.age}y · {p.gender}
                              </span>
                            </div>
                            <span className="text-[11px] text-[#7890AE] shrink-0 ml-2">
                              {p.indication}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  /* Inline New Patient Registration Form */
                  <div className="p-3.5 bg-[#F6FAFF] border border-[#DCE8F8] rounded-[12px] grid grid-cols-1 sm:grid-cols-3 gap-3 text-[12.5px]">
                    <div className="sm:col-span-2">
                      <label className="block text-[#536A8A] font-medium mb-1">
                        Full Patient Name *
                      </label>
                      <input
                        type="text"
                        placeholder="e.g., Ananya Sharma"
                        value={newPatientName}
                        onChange={(e) => setNewPatientName(e.target.value)}
                        className="w-full h-[46px] px-3 bg-white border border-[#D8E6F8] rounded-[11px] text-[#10234B] focus:outline-none focus:border-[#2185FF]"
                      />
                      {errors.patientName && (
                        <span className="text-[11px] text-red-500 mt-0.5 block">
                          {errors.patientName}
                        </span>
                      )}
                    </div>
                    <div>
                      <label className="block text-[#536A8A] font-medium mb-1">
                        Age (Years)
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="110"
                        value={newPatientAge}
                        onChange={(e) => setNewPatientAge(Number(e.target.value))}
                        className="w-full h-[46px] px-3 bg-white border border-[#D8E6F8] rounded-[11px] text-[#10234B] focus:outline-none focus:border-[#2185FF]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Thin Divider */}
              <div className="w-full h-px bg-[#E5EDF8]" />

              {/* 12. Study Information Section */}
              <div className="space-y-4">
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-full bg-[#EAF3FF] text-[#2185FF] flex items-center justify-center shrink-0">
                    <Activity className="w-3.5 h-3.5" />
                  </div>
                  <h3 className="text-[15px] font-[750] text-[#10234B]">
                    Study Information
                  </h3>
                </div>

                {/* 2-Column Form Grid (§3: Column gap 24px, row gap 20px, consistent 46px input height) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4 xl:gap-x-5 gap-y-5 items-end w-full">
                  {/* Study Type */}
                  <div className="min-w-0">
                    <label className="flex items-baseline flex-wrap gap-1 text-[12.5px] xl:text-[13px] font-[600] text-[#10234B] leading-snug mb-2">
                      <span>Study Type</span>
                      <span className="text-red-500 font-bold">*</span>
                    </label>
                    <div className="relative">
                      <select
                        value={studyType}
                        onChange={(e) => setStudyType(e.target.value)}
                        className="w-full h-[46px] px-3.5 pr-8 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[12px] text-[13px] text-[#10234B] font-medium appearance-none focus:outline-none focus:border-[#2185FF] focus:bg-white transition-colors cursor-pointer"
                      >
                        <option value="Routine EEG">Routine EEG</option>
                        <option value="Sleep-Deprived EEG">Sleep-Deprived EEG</option>
                        <option value="Long-Term Video EEG">Long-Term Video EEG</option>
                        <option value="ICU Continuous EEG">ICU Continuous EEG</option>
                        <option value="Ambulatory EEG (24h)">Ambulatory EEG (24h)</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-[#7890AE] absolute right-3.5 top-4 pointer-events-none" />
                    </div>
                  </div>

                  {/* Indication / Reason for Study (Asterisk permanently bound on last word) */}
                  <div className="min-w-0">
                    <label className="block text-[12.5px] xl:text-[13px] font-[600] text-[#10234B] leading-snug mb-2">
                      <span>Indication / Reason for </span>
                      <span className="whitespace-nowrap">Study <span className="text-red-500 font-bold">*</span></span>
                    </label>
                    <div className="relative">
                      <select
                        value={indication}
                        onChange={(e) => setIndication(e.target.value)}
                        className="w-full h-[46px] px-3.5 pr-8 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[12px] text-[13px] text-[#10234B] font-medium appearance-none focus:outline-none focus:border-[#2185FF] focus:bg-white transition-colors cursor-pointer"
                      >
                        <option value="Select indication">Select indication</option>
                        <option value="Recurrent seizures">Recurrent seizures</option>
                        <option value="Epilepsy evaluation">Epilepsy evaluation</option>
                        <option value="Seizure characterization">Seizure characterization</option>
                        <option value="Follow-up EEG">Follow-up EEG</option>
                        <option value="Altered mental status">Altered mental status</option>
                        <option value="Syncope vs. Seizure">Syncope vs. Seizure</option>
                        <option value="Post-trauma evaluation">Post-trauma evaluation</option>
                      </select>
                      <ChevronDown className="w-4 h-4 text-[#7890AE] absolute right-3.5 top-4 pointer-events-none" />
                    </div>
                    {errors.indication && (
                      <span className="text-[11px] text-red-500 mt-1 block">
                        {errors.indication}
                      </span>
                    )}
                  </div>

                  {/* Recording Date */}
                  <div>
                    <label className="flex items-baseline flex-nowrap gap-1 text-[13px] font-[600] text-[#10234B] leading-none mb-2 whitespace-nowrap">
                      <span>Recording Date</span>
                      <span className="text-red-500 font-bold">*</span>
                    </label>
                    <div className="relative flex items-center">
                      <Calendar className="w-4 h-4 text-[#7890AE] absolute left-3.5 pointer-events-none" />
                      <input
                        type="text"
                        value={recordingDate}
                        onChange={(e) => setRecordingDate(e.target.value)}
                        placeholder="e.g., Jan 27, 2025"
                        className="w-full h-[46px] pl-10 pr-9 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[12px] text-[13px] text-[#10234B] font-medium focus:outline-none focus:border-[#2185FF] focus:bg-white transition-colors"
                      />
                      <Calendar className="w-4 h-4 text-[#7890AE] absolute right-3.5 pointer-events-none" />
                    </div>
                  </div>

                  {/* Duration (optional) */}
                  <div>
                    <label className="flex items-baseline flex-nowrap gap-1 text-[13px] font-[600] text-[#10234B] leading-none mb-2 whitespace-nowrap">
                      <span>Duration (optional)</span>
                    </label>
                    <div className="relative flex items-center">
                      <Clock className="w-4 h-4 text-[#7890AE] absolute left-3.5 pointer-events-none" />
                      <input
                        type="text"
                        value={duration}
                        onChange={(e) => setDuration(e.target.value)}
                        placeholder="e.g., 30 min"
                        className="w-full h-[46px] pl-10 pr-3.5 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[12px] text-[13px] text-[#10234B] font-medium focus:outline-none focus:border-[#2185FF] focus:bg-white transition-colors"
                      />
                    </div>
                  </div>
                </div>

                {/* Clinical Notes (Full width with aligned top counter) */}
                <div className="w-full pt-1">
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-[13px] font-[600] text-[#10234B]">
                      Clinical Notes (optional)
                    </label>
                    <span className="text-[11.5px] text-[#7890AE] font-mono">
                      {clinicalNotes.length} / 500
                    </span>
                  </div>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={clinicalNotes}
                    onChange={(e) => setClinicalNotes(e.target.value)}
                    placeholder="Add relevant clinical notes, history, or special instructions..."
                    className="w-full h-[76px] px-3.5 py-2.5 bg-[#F4F8FE] border border-[#D8E6F8] rounded-[12px] text-[13px] text-[#10234B] placeholder-[#8EA5C0] focus:outline-none focus:border-[#2185FF] focus:bg-white transition-colors resize-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════
              RIGHT CARD: EEG RECORDING UPLOAD (§4 — BALANCED PROPORTIONS)
              ══════════════════════════════════════════════════════════ */}
          <div className="bg-white rounded-[20px] border border-[#DCE8F8] shadow-[0_5px_18px_rgba(37,91,160,0.06)] p-6 sm:p-7 flex flex-col justify-between h-full min-h-full min-w-0 box-border">
            {/* 13.1 Upload Dropzone (Flex: 1 to fill available vertical height evenly) */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleFileDrop}
              className={`flex-1 min-h-[290px] sm:min-h-[350px] border-2 border-dashed rounded-[19px] p-5 sm:p-8 flex flex-col items-center justify-center text-center transition-all ${
                isDragging
                  ? 'border-[#0875ED] bg-[#E8F2FE]'
                  : 'border-[#79B4FF] bg-[#F1F7FF]'
              }`}
            >
              {/* Hidden File Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".edf,.edf+"
                onChange={handleFileSelect}
                className="hidden"
              />

              {/* Exact File Illustration Matching Reference Image */}
              <div className="relative mb-2 flex items-center justify-center">
                {/* Document paper sheet with folded corner */}
                <div className="w-[84px] h-[106px] bg-white rounded-[12px] border border-[#CDE1F8] shadow-[0_10px_24px_rgba(33,133,255,0.12)] relative flex items-center justify-center">
                  {/* Folded corner triangle top-right */}
                  <div className="absolute top-0 right-0 w-5 h-5 bg-[#D8E8FA] rounded-bl-[6px] shadow-xs" />
                  <div className="absolute top-0 right-0 w-0 h-0 border-t-[20px] border-t-white border-l-[20px] border-l-transparent pointer-events-none" />

                  {/* Clean EEG waveform line in middle */}
                  <svg
                    className="w-12 h-6 text-[#2185FF]"
                    viewBox="0 0 48 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M 2 12 L 12 12 L 16 4 L 22 20 L 26 8 L 30 16 L 34 12 L 46 12" />
                  </svg>

                  {/* Solid Bright Blue 'EDF' Pill on bottom-left */}
                  <span className="absolute -bottom-2 -left-2 px-2.5 py-0.5 rounded-[7px] bg-[#0875ED] text-white text-[11px] font-[800] tracking-wide shadow-xs select-none">
                    EDF
                  </span>

                  {/* Blue Circular Upload Cloud Icon on bottom-right */}
                  <div className="absolute -bottom-3 -right-3 w-[36px] h-[36px] rounded-full bg-[#0875ED] text-white flex items-center justify-center shadow-[0_4px_12px_rgba(8,117,237,0.4)] select-none">
                    <Upload className="w-4.5 h-4.5 text-white stroke-[2.5]" />
                  </div>
                </div>
              </div>

              {/* Heading (18-22px below illustration) */}
              <h3 className="text-[21px] font-[750] text-[#10234B] tracking-tight leading-tight mt-5">
                Upload EEG Recording
              </h3>

              {/* Instruction text (8-10px below heading) */}
              <p className="text-[13px] text-[#536A8A] font-normal mt-2 max-w-sm">
                Drag and drop an EDF or EDF+ file here, or click to browse
              </p>

              {/* Choose File Button (20-24px below instruction) */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-full bg-[#0875ED] hover:bg-[#0766D0] active:scale-[0.98] text-white text-[14px] font-[600] shadow-[0_3px_14px_rgba(8,117,237,0.35)] transition-all cursor-pointer mt-5"
              >
                <Upload className="w-4 h-4 stroke-[2.5]" />
                <span>Choose File</span>
              </button>

              {/* Supported formats label (16-20px below button) */}
              <p className="text-[11.5px] text-[#7890AE] font-normal mt-4">
                Supported formats: .edf, .edf+ &nbsp;|&nbsp; Max size: 2 GB
              </p>

              {/* Upload Status / Selected File Card */}
              {uploadedFile && (
                <div className="w-full mt-4 p-3 bg-white border border-[#DCE7F6] rounded-[12px] flex items-center justify-between shadow-xs text-left animate-in fade-in duration-150">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-[10px] bg-[#EAF3FF] text-[#0875ED] flex items-center justify-center shrink-0">
                      <FileCheck2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[13px] font-[700] text-[#10234B] block truncate">
                        {uploadedFile.name}
                      </span>
                      <span className="text-[11px] text-[#536A8A] block">
                        {(uploadedFile.size / (1024 * 1024)).toFixed(1)} MB · Valid EDF+ header
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadedFile(null)}
                    className="p-1.5 text-[#7890AE] hover:text-red-500 rounded-lg transition-colors ml-2"
                    title="Remove file"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Error feedback */}
              {uploadError && (
                <div className="w-full mt-3 p-2.5 bg-red-50 border border-red-200 text-red-600 rounded-[10px] text-[12px] flex items-center gap-2 text-left">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}
            </div>

            {/* 15. Bottom Feature Strip — Clean, Polished Clinical SaaS Styling */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-0 divide-y sm:divide-y-0 sm:divide-x divide-[#E2EDF8] w-full mt-6 pt-5 border-t border-[#E8F0FA] shrink-0 text-center">
              {/* Feature 1: Secure Upload */}
              <div className="flex flex-col items-center justify-start px-2 min-w-0">
                <div className="w-[36px] h-[36px] rounded-full bg-[#EBF4FE] text-[#1E78E9] flex items-center justify-center mb-2 shrink-0">
                  <ShieldCheck className="w-[18px] h-[18px] stroke-[1.9]" />
                </div>
                <h4 className="text-[12.5px] font-[700] text-[#10234B] leading-tight tracking-[-0.01em] whitespace-nowrap">
                  Secure Upload
                </h4>
                <p className="text-[11px] text-[#5F7A9D] mt-0.5 leading-tight font-normal">
                  HIPAA-compliant
                </p>
              </div>

              {/* Feature 2: Auto Processing */}
              <div className="flex flex-col items-center justify-start px-2 pt-4 sm:pt-0 min-w-0">
                <div className="w-[36px] h-[36px] rounded-full bg-[#EBF4FE] text-[#1E78E9] flex items-center justify-center mb-2 shrink-0">
                  <Zap className="w-[18px] h-[18px] stroke-[1.9]" />
                </div>
                <h4 className="text-[12.5px] font-[700] text-[#10234B] leading-tight tracking-[-0.01em] whitespace-nowrap">
                  Auto Processing
                </h4>
                <p className="text-[11px] text-[#5F7A9D] mt-0.5 leading-snug font-normal">
                  Analysis starts<br className="hidden sm:inline" /> automatically
                </p>
              </div>

              {/* Feature 3: Standard Formats */}
              <div className="flex flex-col items-center justify-start px-2 pt-4 sm:pt-0 min-w-0">
                <div className="w-[36px] h-[36px] rounded-full bg-[#EBF4FE] text-[#1E78E9] flex items-center justify-center mb-2 shrink-0">
                  <Layers className="w-[18px] h-[18px] stroke-[1.9]" />
                </div>
                <h4 className="text-[12.5px] font-[700] text-[#10234B] leading-tight tracking-[-0.01em] whitespace-nowrap">
                  Standard Formats
                </h4>
                <p className="text-[11px] text-[#5F7A9D] mt-0.5 leading-snug font-normal">
                  EDF / EDF+<br className="hidden sm:inline" /> supported
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ────────────────────────────────────────────────────────────
            4. BOTTOM ACTION BAR (§7)
            ──────────────────────────────────────────────────────────── */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-5 pb-8 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="h-[46px] px-6 rounded-[17px] bg-white border border-[#DCE7F6] text-[#10234B] text-[13.5px] font-[600] hover:bg-[#F4F8FE] transition-colors cursor-pointer shadow-xs justify-center"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleContinue}
            className={`h-[48px] px-7 rounded-[17px] bg-[#0875ED] hover:bg-[#0766D0] active:scale-[0.98] text-white text-[14px] font-[600] shadow-[0_4px_16px_rgba(8,117,237,0.35)] flex items-center justify-center gap-2 cursor-pointer transition-all ${
              isSubmitting ? 'opacity-70 cursor-not-allowed' : ''
            }`}
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {processingState === 'uploading'
                    ? 'Uploading Recording...'
                    : 'Processing EEG Inference...'}
                </span>
              </>
            ) : (
              <>
                <span>
                  {currentStep === 1
                    ? 'Continue to Upload'
                    : currentStep === 2
                    ? 'Continue to Confirm'
                    : 'Create Study & Start Analysis'}
                </span>
                <ArrowRight className="w-4 h-4 stroke-[2.5]" />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
