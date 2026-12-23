import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Lock,
  Search,
  X,
} from 'lucide-react';
import { IdCardScannerView } from './IdCardScannerView';
import type { ParsedIdCardResult } from '../utils/idCardOcr';
import {
  findComplaintsByUserKey,
  generateUserLookupKey,
} from '../utils/storage';
import type { UserComplaintRecord, VisionMode } from '../types/complaint';

interface StatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthenticated: (userKey: string, records: UserComplaintRecord[]) => void;
  onSpeak?: (text: string) => void;
  visionMode: VisionMode;
}

export function StatusModal({
  isOpen,
  onClose,
  onAuthenticated,
  onSpeak,
  visionMode,
}: StatusModalProps) {
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const [name, setName] = useState('');
  const [birth6, setBirth6] = useState('');
  const [pin4, setPin4] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [ocrHint, setOcrHint] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);

  const isLowVision = visionMode === 'lowVision';
  const isPresbyopia = visionMode === 'presbyopia';

  const resetLoginState = useCallback(() => {
    setIsCameraOpen(false);
    setName('');
    setBirth6('');
    setPin4('');
    setErrorMsg(null);
    setOcrHint(null);
    setIsChecking(false);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      resetLoginState();
    }
  }, [isOpen, resetLoginState]);

  if (!isOpen) return null;

  const handleOpenIdScan = () => {
    setErrorMsg(null);
    setOcrHint(null);
    setIsCameraOpen(true);
  };

  const handleScanDetected = (parsed: ParsedIdCardResult) => {
    setIsCameraOpen(false);
    if (parsed.name) setName(parsed.name);
    if (parsed.rrnFront) setBirth6(parsed.rrnFront);

    if (parsed.name && parsed.rrnFront) {
      setOcrHint('이름과 생년월일이 채워졌습니다. 비밀번호 4자리만 입력해 주세요.');
      window.setTimeout(() => {
        pinInputRef.current?.focus();
      }, 60);
    } else {
      setOcrHint('인식되지 않은 항목과 비밀번호 4자리를 직접 입력해 주세요.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const trimmedName = name.trim();
    const digitsBirth = birth6.replace(/\D/g, '');
    const digitsPin = pin4.replace(/\D/g, '');

    if (!trimmedName || digitsBirth.length !== 6 || digitsPin.length !== 4) {
      setErrorMsg('성명, 생년월일 6자리, 비밀번호 4자리를 모두 입력해 주세요.');
      return;
    }

    setIsChecking(true);
    try {
      const userKey = await generateUserLookupKey(
        trimmedName,
        digitsBirth,
        digitsPin,
      );
      const matched = findComplaintsByUserKey(userKey);

      if (matched.length === 0) {
        setErrorMsg(
          '일치하는 민원 내역이 없습니다. 성명, 생년월일 6자리, 비밀번호 4자리를 다시 확인해 주세요.',
        );
        return;
      }

      // 인증 성공 즉시 입력값 파기 후 내 민원 오버뷰로 이동
      resetLoginState();
      onAuthenticated(userKey, matched);
    } catch {
      setErrorMsg('조회 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    } finally {
      setIsChecking(false);
    }
  };

  const handleClose = () => {
    resetLoginState();
    onClose();
  };

  const inputClass = isLowVision
    ? 'w-full rounded-2xl bg-black border-2 border-yellow-400 text-white placeholder:text-slate-400 px-5 py-4 text-xl font-bold outline-none focus:ring-4 focus:ring-yellow-300'
    : isPresbyopia
      ? 'w-full rounded-2xl bg-white border-2 border-slate-300 focus:border-[#1D4ED8] focus:ring-4 focus:ring-blue-100 text-slate-900 px-5 py-4 text-xl font-medium tracking-wide outline-none'
      : 'w-full rounded-2xl bg-white border-2 border-slate-300 focus:border-[#1D4ED8] focus:ring-4 focus:ring-blue-100 text-slate-900 px-5 py-4 text-lg font-medium outline-none';

  const labelClass = isLowVision
    ? 'block text-base font-extrabold text-[#FACC15] mb-2'
    : 'block text-base font-extrabold text-slate-800 mb-2';

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-login-modal-title"
    >
      <div
        className={`w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl ${
          isLowVision
            ? 'bg-[#111111] border-2 border-yellow-400 text-white'
            : 'bg-white border border-slate-200 text-slate-900'
        }`}
      >
        {/* 모달 상단 */}
        <div
          className={`sticky top-0 z-20 border-b px-6 py-5 flex items-center justify-between gap-3 ${
            isLowVision
              ? 'bg-black border-yellow-400'
              : 'bg-white border-slate-100'
          }`}
        >
          <div>
            <h2
              id="status-login-modal-title"
              className={`text-xl sm:text-2xl font-extrabold ${
                isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
              }`}
            >
              {isCameraOpen ? '신분증으로 간편 채우기' : '내 민원 진행상태 조회'}
            </h2>
            <p
              className={`text-sm mt-0.5 ${
                isLowVision ? 'text-white' : 'text-slate-500'
              }`}
            >
              {isCameraOpen
                ? '신분증을 네모 칸에 대고 있으면 이름과 생년월일이 자동 입력됩니다.'
                : '접수번호 없이 성명, 생년월일 6자리, 비밀번호 4자리로 확인하세요.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className={`p-2.5 rounded-full transition-colors cursor-pointer shrink-0 ${
              isLowVision
                ? 'text-[#FACC15] hover:bg-yellow-400 hover:text-black border-2 border-yellow-400'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
            }`}
            aria-label="조회 창 닫기"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* 1. 신분증 스캔 자동 채우기 뷰 */}
        {isCameraOpen ? (
          <IdCardScannerView
            visionMode={visionMode}
            onDetected={handleScanDetected}
            onCancel={() => setIsCameraOpen(false)}
            onSpeak={onSpeak}
          />
        ) : (
          /* 2. 성명 + 생년월일 6자리 + 비밀번호 4자리 조회 폼 */
          <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-5">
            {ocrHint && (
              <div
                role="status"
                className={`rounded-2xl px-4 py-3 flex items-start gap-2.5 text-sm font-bold leading-relaxed ${
                  isLowVision
                    ? 'bg-black border-2 border-yellow-400 text-[#FACC15]'
                    : 'bg-blue-50 border border-blue-200 text-[#1D4ED8]'
                }`}
              >
                <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{ocrHint}</span>
              </div>
            )}

            {/* 1. 성명 */}
            <div>
              <label htmlFor="lookup-name-input" className={labelClass}>
                성명
              </label>
              <input
                id="lookup-name-input"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrorMsg(null);
                }}
                placeholder="홍길동"
                autoComplete="off"
                className={inputClass}
              />
            </div>

            {/* 2. 생년월일 6자리 */}
            <div>
              <label htmlFor="lookup-birth6-input" className={labelClass}>
                생년월일 6자리
              </label>
              <input
                id="lookup-birth6-input"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={birth6}
                onChange={(e) => {
                  setBirth6(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setErrorMsg(null);
                }}
                placeholder="예: 600101 (YYMMDD)"
                autoComplete="off"
                className={`${inputClass} tracking-widest`}
              />
            </div>

            {/* 3. 비밀번호 4자리 */}
            <div>
              <label htmlFor="lookup-pin4-input" className={labelClass}>
                비밀번호 4자리
              </label>
              <input
                ref={pinInputRef}
                id="lookup-pin4-input"
                type="password"
                inputMode="numeric"
                maxLength={4}
                value={pin4}
                onChange={(e) => {
                  setPin4(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setErrorMsg(null);
                }}
                placeholder="•••• (접수 시 입력한 4자리 또는 연락처 뒤 4자리)"
                autoComplete="new-password"
                className={`${inputClass} tracking-widest`}
              />
            </div>

            {errorMsg && (
              <div
                role="alert"
                className={`rounded-2xl px-4 py-3.5 flex items-start gap-2.5 text-sm sm:text-base font-bold leading-relaxed ${
                  isLowVision
                    ? 'bg-black border-2 border-yellow-400 text-[#FACC15]'
                    : 'bg-slate-100 border-2 border-slate-300 text-slate-900'
                }`}
              >
                <AlertCircle
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                />
                <span>{errorMsg}</span>
              </div>
            )}

            <div
              className={`rounded-2xl px-4 py-3 flex items-center gap-2 text-xs sm:text-sm ${
                isLowVision
                  ? 'bg-black border border-yellow-400/70 text-yellow-200'
                  : 'bg-[#F8FAFC] border border-slate-200 text-slate-600'
              }`}
            >
              <Lock
                className={`w-4 h-4 shrink-0 ${
                  isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                }`}
              />
              <span>
                입력하신 정보는 단방향 암호화(SHA-256)로 대조되어 본인의 민원만 안전하게 열람됩니다.
              </span>
            </div>

            {/* 하단 대형 버튼 + 신분증 스캔 자동 채우기 보조 버튼 */}
            <div className="space-y-3 pt-1">
              <button
                type="submit"
                disabled={isChecking}
                className={`w-full rounded-2xl font-extrabold text-xl inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 ${
                  isLowVision
                    ? 'py-6 px-6 bg-[#FACC15] hover:bg-yellow-300 text-black border-4 border-white'
                    : 'py-5 px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-md'
                }`}
              >
                <Search className="w-6 h-6 shrink-0" />
                <span>내 민원 한눈에 보기</span>
              </button>

              <button
                type="button"
                onClick={handleOpenIdScan}
                className={`w-full rounded-2xl font-extrabold text-base inline-flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isLowVision
                    ? 'py-4 px-5 bg-black border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400/20'
                    : 'py-4 px-5 bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] border-2 border-blue-200'
                }`}
              >
                <Camera className="w-5 h-5 shrink-0" />
                <span>신분증 스캔으로 이름·생년월일 자동 채우기</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
