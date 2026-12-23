import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Lock,
  PenLine,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  IdCardScannerView,
} from './IdCardScannerView';
import type { ParsedIdCardResult } from '../utils/idCardOcr';
import type { EphemeralApplicantInfo, VisionMode } from '../types/complaint';

interface ApplicantInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmPrint: (info: EphemeralApplicantInfo) => void;
  onSkipHandwritePrint: () => void;
  onSpeak?: (text: string) => void;
  visionMode: VisionMode;
}

function formatKoreanPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 3) return digits;
  if (digits.length <= 7) return `${digits.slice(0, 3)}-${digits.slice(3)}`;
  return `${digits.slice(0, 3)}-${digits.slice(3, 7)}-${digits.slice(7)}`;
}

export function ApplicantInfoModal({
  isOpen,
  onClose,
  onConfirmPrint,
  onSkipHandwritePrint,
  onSpeak,
  visionMode,
}: ApplicantInfoModalProps) {
  const [isCameraOpen, setIsCameraOpen] = useState(false);

  const [name, setName] = useState('');
  const [rrnFront, setRrnFront] = useState('');
  const [rrnBack, setRrnBack] = useState('');
  const [phone, setPhone] = useState('');
  const [lookupPin, setLookupPin] = useState('');

  const [pinError, setPinError] = useState<string | null>(null);
  const [ocrNotice, setOcrNotice] = useState<{
    type: 'success' | 'partial';
    message: string;
  } | null>(null);

  const isLowVision = visionMode === 'lowVision';
  const isPresbyopia = visionMode === 'presbyopia';

  const clearAllState = useCallback(() => {
    setIsCameraOpen(false);
    setName('');
    setRrnFront('');
    setRrnBack('');
    setPhone('');
    setLookupPin('');
    setPinError(null);
    setOcrNotice(null);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearAllState();
    }
  }, [isOpen, clearAllState]);

  if (!isOpen) return null;

  const handleOpenCamera = () => {
    setOcrNotice(null);
    setIsCameraOpen(true);
  };

  const handleIdCardDetected = (parsed: ParsedIdCardResult) => {
    setIsCameraOpen(false);
    if (parsed.name) setName(parsed.name);
    if (parsed.rrnFront) setRrnFront(parsed.rrnFront);
    if (parsed.rrnBack) setRrnBack(parsed.rrnBack);

    if (parsed.name && parsed.rrnFront && parsed.rrnBack) {
      setOcrNotice({
        type: 'success',
        message:
          '신분증 인식이 완료되었습니다. 오타가 없는지 확인하고 연락처·조회 비밀번호를 입력해 주세요.',
      });
    } else {
      setOcrNotice({
        type: 'partial',
        message: '인식되지 않은 항목만 직접 입력해 주세요.',
      });
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedPin = lookupPin.replace(/\D/g, '');
    if (cleanedPin.length > 0 && cleanedPin.length < 4) {
      setPinError(
        '조회용 비밀번호는 숫자 4자리로 입력하거나, 비워 두시면 연락처 뒤 4자리가 자동 적용됩니다.',
      );
      return;
    }
    setPinError(null);
    const payload: EphemeralApplicantInfo = {
      name: name.trim(),
      rrnFront: rrnFront.trim(),
      rrnBack: rrnBack.trim(),
      phone: phone.trim(),
      lookupPin: cleanedPin,
    };
    clearAllState();
    onConfirmPrint(payload);
  };

  const handleSkip = () => {
    clearAllState();
    onSkipHandwritePrint();
  };

  const handleClose = () => {
    clearAllState();
    onClose();
  };

  const inputBaseClass = isLowVision
    ? 'w-full rounded-2xl bg-black border-2 border-yellow-400 text-white placeholder:text-slate-400 px-5 py-4 text-lg font-bold outline-none focus:ring-4 focus:ring-yellow-300'
    : isPresbyopia
      ? 'w-full rounded-2xl bg-white border-2 border-slate-300 focus:border-[#1D4ED8] focus:ring-4 focus:ring-blue-100 text-slate-900 px-5 py-4 text-lg font-medium tracking-wide outline-none'
      : 'w-full rounded-2xl bg-white border-2 border-slate-300 focus:border-[#1D4ED8] focus:ring-4 focus:ring-blue-100 text-slate-900 px-4 py-3.5 text-base font-medium outline-none';

  const labelClass = isLowVision
    ? 'block text-base font-extrabold text-[#FACC15] mb-2'
    : 'block text-sm sm:text-base font-extrabold text-slate-800 mb-2';

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="applicant-info-modal-title"
    >
      <div
        className={`w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl ${
          isLowVision
            ? 'bg-[#111111] border-2 border-yellow-400 text-white'
            : 'bg-white border border-slate-200 text-slate-900'
        }`}
      >
        {/* 모달 헤더 */}
        <div
          className={`sticky top-0 z-20 border-b px-6 py-5 flex items-center justify-between gap-3 ${
            isLowVision
              ? 'bg-black border-yellow-400'
              : 'bg-white border-slate-100'
          }`}
        >
          <div>
            <h2
              id="applicant-info-modal-title"
              className={`text-xl sm:text-2xl font-extrabold ${
                isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
              }`}
            >
              {isCameraOpen ? '신분증 자동 인식' : '신청인 인적사항 입력'}
            </h2>
            <p
              className={`text-sm mt-0.5 ${
                isLowVision ? 'text-white' : 'text-slate-500'
              }`}
            >
              {isCameraOpen
                ? '버튼을 누르지 않아도 네모 칸에 대고 있으면 자동으로 읽습니다.'
                : '출력 서류에 자동 기입되며, 나중에 내 민원을 조회할 때도 사용됩니다.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className={`p-2.5 rounded-full transition-colors cursor-pointer shrink-0 ${
              isLowVision
                ? 'text-[#FACC15] border-2 border-yellow-400 hover:bg-[#FACC15] hover:text-black'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
            }`}
            aria-label="인적사항 입력 창 닫기"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* 1. 핸즈프리 웹캠 자동 스캔 뷰 */}
        {isCameraOpen ? (
          <IdCardScannerView
            visionMode={visionMode}
            onDetected={handleIdCardDetected}
            onCancel={() => setIsCameraOpen(false)}
            onSpeak={onSpeak}
          />
        ) : (
          /* 2. 인적사항 + 조회용 비밀번호 4자리 입력 폼 */
          <form onSubmit={handleSubmit} className="p-6 space-y-6">
            <div className="space-y-3">
              <button
                type="button"
                onClick={handleOpenCamera}
                className={`w-full rounded-2xl py-4 px-5 font-extrabold text-base sm:text-lg inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                  isLowVision
                    ? 'bg-black border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400/20'
                    : 'bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] border-2 border-blue-200'
                }`}
              >
                <Camera className="w-6 h-6 shrink-0" />
                <span>신분증 스캔하기 (자동 인식)</span>
              </button>

              {ocrNotice && (
                <div
                  role="status"
                  className={`rounded-2xl px-4 py-3 flex items-start gap-2.5 text-sm font-bold leading-relaxed ${
                    isLowVision
                      ? 'bg-black border-2 border-yellow-400 text-[#FACC15]'
                      : ocrNotice.type === 'success'
                        ? 'bg-blue-50 border border-blue-200 text-[#1D4ED8]'
                        : 'bg-slate-100 border border-slate-300 text-slate-800'
                  }`}
                >
                  {ocrNotice.type === 'success' ? (
                    <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  )}
                  <span>{ocrNotice.message}</span>
                </div>
              )}
            </div>

            <div className="space-y-5">
              {/* 성명 */}
              <div>
                <label htmlFor="applicant-modal-name" className={labelClass}>
                  성명
                </label>
                <input
                  id="applicant-modal-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="홍길동"
                  autoComplete="off"
                  className={inputBaseClass}
                />
              </div>

              {/* 주민등록번호 (앞 6자리 - 뒤 7자리 마스킹) */}
              <div>
                <label
                  htmlFor="applicant-modal-rrn-front"
                  className={labelClass}
                >
                  주민등록번호 (앞 6자리는 조회용 생년월일로 사용)
                </label>
                <div className="flex items-center gap-2.5">
                  <input
                    id="applicant-modal-rrn-front"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={rrnFront}
                    onChange={(e) =>
                      setRrnFront(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="생년월일 6자리"
                    autoComplete="off"
                    aria-label="주민등록번호 앞 6자리"
                    className={inputBaseClass}
                  />
                  <span
                    className={`text-xl font-extrabold shrink-0 ${
                      isLowVision ? 'text-[#FACC15]' : 'text-slate-400'
                    }`}
                    aria-hidden="true"
                  >
                    -
                  </span>
                  <input
                    id="applicant-modal-rrn-back"
                    type="password"
                    inputMode="numeric"
                    maxLength={7}
                    value={rrnBack}
                    onChange={(e) =>
                      setRrnBack(e.target.value.replace(/\D/g, '').slice(0, 7))
                    }
                    placeholder="•••••••"
                    autoComplete="new-password"
                    aria-label="주민등록번호 뒤 7자리 (보안 마스킹)"
                    className={inputBaseClass}
                  />
                </div>
              </div>

              {/* 연락처 */}
              <div>
                <label htmlFor="applicant-modal-phone" className={labelClass}>
                  연락처 (휴대폰 번호)
                </label>
                <input
                  id="applicant-modal-phone"
                  type="tel"
                  inputMode="tel"
                  maxLength={13}
                  value={phone}
                  onChange={(e) => setPhone(formatKoreanPhone(e.target.value))}
                  placeholder="010-0000-0000"
                  autoComplete="off"
                  className={inputBaseClass}
                />
              </div>

              {/* 조회용 비밀번호 4자리 */}
              <div>
                <label
                  htmlFor="applicant-modal-lookup-pin"
                  className={`${labelClass} flex items-center gap-1.5`}
                >
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>비밀번호 4자리 (내 민원 조회용)</span>
                </label>
                <input
                  id="applicant-modal-lookup-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={lookupPin}
                  onChange={(e) => {
                    setLookupPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setPinError(null);
                  }}
                  placeholder="•••• (미입력 시 연락처 뒤 4자리 자동 적용)"
                  autoComplete="new-password"
                  className={inputBaseClass}
                />
                {pinError && (
                  <p
                    role="alert"
                    className={`mt-2 text-xs sm:text-sm font-bold ${
                      isLowVision ? 'text-red-400' : 'text-red-600'
                    }`}
                  >
                    {pinError}
                  </p>
                )}
                <p
                  className={`mt-1.5 text-xs sm:text-sm ${
                    isLowVision ? 'text-yellow-200' : 'text-slate-500'
                  }`}
                >
                  {lookupPin.length === 4
                    ? '입력하신 4자리 비밀번호로 조회용 암호화 키가 생성됩니다.'
                    : phone.replace(/\D/g, '').length >= 4
                      ? '미입력 시 입력하신 연락처 뒤 4자리가 조회 비밀번호로 자동 적용됩니다.'
                      : '나중에 [민원 진행상태 조회]에서 성명 + 생년월일 6자리 + 비밀번호 4자리로 내 민원을 한눈에 볼 수 있습니다.'}
                </p>
              </div>
            </div>

            {/* 개인정보 보호 안내 */}
            <div
              className={`rounded-2xl px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm leading-relaxed ${
                isLowVision
                  ? 'bg-black border border-yellow-400/70 text-yellow-200'
                  : 'bg-[#F8FAFC] border border-slate-200 text-slate-600'
              }`}
            >
              <ShieldCheck
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                }`}
              />
              <span>
                성명·생년월일·비밀번호 원본은 기기에 절대 저장되지 않으며, 단방향 암호화(SHA-256) 키로만 변환되어 안전하게 보호됩니다.
              </span>
            </div>

            {/* 하단 액션 버튼 */}
            <div className="space-y-3 pt-1">
              <button
                type="submit"
                className={`w-full rounded-2xl font-extrabold text-lg sm:text-xl inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                  isLowVision
                    ? 'py-6 px-6 bg-[#FACC15] hover:bg-yellow-300 text-black border-4 border-white'
                    : 'py-5 px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-md'
                }`}
              >
                <Printer className="w-6 h-6 shrink-0" />
                <span>입력 완료 및 서류 출력</span>
              </button>

              <button
                type="button"
                onClick={handleSkip}
                className={`w-full rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  isLowVision
                    ? 'py-4 px-5 bg-black border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400/20'
                    : 'py-3.5 px-5 bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <PenLine className="w-5 h-5 shrink-0" />
                <span>수기로 직접 적고 바로 출력</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
