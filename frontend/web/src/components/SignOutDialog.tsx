/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { LogOut, Loader2, AlertCircle } from 'lucide-react';

interface SignOutDialogProps {
  isOpen: boolean;
  isSigningOut: boolean;
  errorMessage: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export const SignOutDialog: React.FC<SignOutDialogProps> = ({
  isOpen,
  isSigningOut,
  errorMessage,
  onCancel,
  onConfirm,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSigningOut) {
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSigningOut, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-[#071A38]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sign-out-dialog-title"
      aria-describedby="sign-out-dialog-description"
      onClick={() => {
        if (!isSigningOut) onCancel();
      }}
    >
      <div
        className="bg-white rounded-[18px] border border-[#D8E4F2] shadow-[0_20px_50px_rgba(16,35,75,0.18)] w-full max-w-[420px] p-6 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-full bg-[#EAF2FB] border border-[#D4E4F7] text-[#2469C9] flex items-center justify-center shrink-0">
            <LogOut className="w-5 h-5 stroke-[2.2]" />
          </div>

          <div className="min-w-0 flex-1">
            <h2
              id="sign-out-dialog-title"
              className="text-[18px] font-bold text-[#10234B] leading-snug tracking-tight"
            >
              Sign Out?
            </h2>
            <p
              id="sign-out-dialog-description"
              className="text-[14px] text-[#536A8A] leading-relaxed mt-1.5"
            >
              Are you sure you want to end your NeuroVision session?
            </p>
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#B91C1C]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={isSigningOut}
            onClick={onCancel}
            className="h-[40px] px-4 rounded-[11px] bg-white border border-[#D8E4F2] text-[#10234B] text-[13.5px] font-semibold hover:bg-[#F2F7FD] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={isSigningOut}
            onClick={onConfirm}
            className="h-[40px] px-5 rounded-[11px] bg-[#2469C9] hover:bg-[#1C5BB4] text-white text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 shadow-[0_2px_8px_rgba(36,105,201,0.25)] disabled:opacity-75 disabled:cursor-not-allowed transition-colors cursor-pointer min-w-[116px]"
          >
            {isSigningOut && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
            <span>{isSigningOut ? 'Signing out...' : 'Sign Out'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
