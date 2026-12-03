/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  Mail,
  ShieldCheck,
  Loader2,
  AlertCircle,
  Eye,
  EyeOff,
} from 'lucide-react';
import { AuthenticatedClinician, initiateSsoLogin, loginWithCredentials } from '../lib/auth';
import { LoginEegStrip } from './LoginEegStrip';

interface LoginPageProps {
  onSuccess: (user: AuthenticatedClinician) => void;
  onBackToHome: () => void;
}

export const LoginPage: React.FC<LoginPageProps> = ({
  onSuccess,
  onBackToHome,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgSlug, setOrgSlug] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const submitLockRef = useRef(false);
  const showLocalLogin = !import.meta.env.PROD || import.meta.env.VITE_ENABLE_LOCAL_LOGIN === 'true';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || isSubmitting) return;

    if (!email.trim() || !password) {
      setErrorMessage('Please enter both your clinical email address and password.');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await loginWithCredentials(email.trim(), password);
      if (result.authenticated && result.user) {
        onSuccess(result.user);
      } else {
        setErrorMessage('Unable to verify your clinical session. Please try again.');
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to sign in. Please verify your credentials.'
      );
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#EEF5FD] flex flex-col justify-between text-[#10234B]">
      {/* Header */}
      <header className="h-[76px] bg-white border-b border-[#D8E4F2]">
        <div className="max-w-[1200px] mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToHome}
            className="flex items-center gap-2.5 text-[#10234B] whitespace-nowrap shrink-0 cursor-pointer"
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
            <span className="text-[20px] font-bold tracking-tight">
              NeuroVision<sup className="text-[11px] font-semibold text-[#536A8A] ml-0.5">™</sup>
            </span>
          </button>

          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#536A8A] hover:text-[#10234B] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
        </div>
      </header>

      {/* Main Sign-In Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-[920px] grid grid-cols-1 md:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] bg-white rounded-[22px] border border-[#D8E4F2] shadow-[0_12px_38px_rgba(25,75,135,0.08)] overflow-hidden">
          {/* Left Clinical Context Panel */}
          <div className="relative overflow-hidden bg-gradient-to-br from-[#061D45] via-[#0A3470] to-[#0E285D] text-white p-7 sm:p-10 flex flex-col justify-between gap-7">
            {/* Subtle architectural grid texture */}
            <div
              className="absolute inset-0 pointer-events-none opacity-[0.045]"
              style={{
                backgroundImage:
                  'linear-gradient(to right, #FFFFFF 1px, transparent 1px), linear-gradient(to bottom, #FFFFFF 1px, transparent 1px)',
                backgroundSize: '36px 36px',
              }}
            />

            <div className="relative z-10">
              <span className="text-[12px] font-semibold tracking-[0.12em] uppercase text-[#7CC4FF]">
                Clinician Portal
              </span>
              <h1 className="text-[26px] sm:text-[31px] font-bold tracking-tight leading-[1.15] mt-2">
                Sign in to NeuroVision
              </h1>
              <p className="text-[14px] text-[#C8DDF8] leading-relaxed mt-3">
                Access multi-channel EEG studies, automated spike triage, and longitudinal patient records.
              </p>
            </div>

            {/* Live Dynamic EEG Waveform Strip */}
            <div className="relative z-10 py-4 border-y border-white/12">
              <LoginEegStrip />
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11.5px] text-[#A9C9F2] tabular-nums">
                <span>ACNS 10-20 Montage</span>
                <span>21–128 Channels · 512 Hz</span>
              </div>
            </div>

            <div className="relative z-10 space-y-2.5 text-[13px] text-[#D7E7FA]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
                <span>Server-validated sessions with ACNS audit logging</span>
              </div>
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
                <span>Protected clinical routes lock automatically on sign-out</span>
              </div>
            </div>
          </div>

          {/* Right Form Panel */}
          <div className="p-7 sm:p-9 flex flex-col justify-center">
            <h2 className="text-[22px] font-bold text-[#10234B] tracking-tight">
              Clinician Credentials
            </h2>
            <p className="text-[13.5px] text-[#536A8A] mt-1">
              Enter your clinical email and password to begin your session.
            </p>

            {errorMessage && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3 text-[13px] text-[#B91C1C]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="nv-login-email"
                  className="block text-[13px] font-semibold text-[#10234B] mb-1.5"
                >
                  Clinical Email
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#7890AD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="nv-login-email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={isSubmitting}
                    placeholder="name@neurovision.org"
                    className="w-full h-[44px] pl-10 pr-3.5 bg-[#F6F9FE] border border-[#D8E4F2] rounded-[11px] text-[14px] text-[#10234B] placeholder-[#7890AD] focus:outline-none focus:bg-white focus:border-[#2469C9] transition-colors"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="nv-login-password"
                  className="block text-[13px] font-semibold text-[#10234B] mb-1.5"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7890AD] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="nv-login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={isSubmitting}
                    placeholder="Enter your password"
                    className="w-full h-[44px] pl-10 pr-10 bg-[#F6F9FE] border border-[#D8E4F2] rounded-[11px] text-[14px] text-[#10234B] placeholder-[#7890AD] focus:outline-none focus:bg-white focus:border-[#2469C9] transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#7890AD] hover:text-[#10234B] p-1 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-3 rounded-xl bg-[#F4F8FE] border border-[#DCE8F7] p-4">
                <div className="text-[12px] font-semibold text-[#10234B]">
                  Hospital Single Sign-On (SSO)
                </div>
                <input
                  type="text"
                  value={orgSlug}
                  onChange={(e) => setOrgSlug(e.target.value)}
                  placeholder="Hospital / organization slug (optional)"
                  className="w-full h-[38px] px-3 rounded-[10px] border border-[#DCE6F3] bg-white text-[13px] text-[#10234B] placeholder:text-[#8BA0BA] focus:outline-none focus:border-[#2469C9]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => initiateSsoLogin('oidc', orgSlug)}
                    className="h-[40px] rounded-[10px] bg-[#10234B] hover:bg-[#19346B] text-white text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    Sign in with OIDC
                  </button>
                  <button
                    type="button"
                    onClick={() => initiateSsoLogin('saml', orgSlug)}
                    className="h-[40px] rounded-[10px] border border-[#2469C9] bg-white hover:bg-[#EDF4FD] text-[#2469C9] text-[13px] font-semibold transition-colors cursor-pointer"
                  >
                    Sign in with SAML 2.0
                  </button>
                </div>
              </div>

              {showLocalLogin && (
                <>
                  <div className="text-[11px] uppercase tracking-wider text-[#7890AD] text-center pt-1">
                    Development / Authorized Break-Glass Login
                  </div>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full h-[46px] rounded-[12px] bg-[#2469C9] hover:bg-[#1C5BB4] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_3px_12px_rgba(36,105,201,0.28)] disabled:opacity-75 disabled:cursor-not-allowed transition-colors cursor-pointer mt-2"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Signing in...</span>
                      </>
                    ) : (
                      <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
                </>
              )}
            </form>
          </div>
        </div>
      </main>

      <footer className="py-4 text-center text-[12.5px] text-[#6683AA]">
        NeuroVision™ Clinical EEG Copilot · Authorized Medical Personnel Only
      </footer>
    </div>
  );
};
