import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  FlaskConical,
  Lock,
  RotateCcw,
  Search,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  COMPLAINT_STATUS_STEPS,
  type MinimalComplaintRecord,
  type VisionMode,
} from '../types/complaint';
import {
  advanceComplaintStep,
  findComplaintByCredentials,
  getStatusLabel,
} from '../utils/storage';

interface StatusModalProps {
  isOpen: boolean;
  onClose: () => void;
  visionMode: VisionMode;
}

const STEP_ICONS = [ClipboardCheck, UserCheck, Wrench, CheckCircle2];

export function StatusModal({
  isOpen,
  onClose,
  visionMode,
}: StatusModalProps) {
  const [receiptInput, setReceiptInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [matchedRecord, setMatchedRecord] =
    useState<MinimalComplaintRecord | null>(null);
  const [notFoundError, setNotFoundError] = useState(false);

  const isLowVision = visionMode === 'lowVision';
  const isPresbyopia = visionMode === 'presbyopia';

  // 공용 키오스크 보안: 모달을 닫거나 열 때마다 조회 입력값과 결과 즉시 초기화
  const resetLookupState = () => {
    setReceiptInput('');
    setPinInput('');
    setMatchedRecord(null);
    setNotFoundError(false);
  };

  useEffect(() => {
    if (!isOpen) {
      resetLookupState();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const found = findComplaintByCredentials(receiptInput, pinInput);
    if (found) {
      setMatchedRecord(found);
      setNotFoundError(false);
    } else {
      setMatchedRecord(null);
      setNotFoundError(true);
    }
  };

  const handleAdvanceDemo = () => {
    if (!matchedRecord || matchedRecord.statusStep >= 4) return;
    const updated = advanceComplaintStep(matchedRecord.receiptId);
    if (updated) {
      setMatchedRecord(updated);
    }
  };

  const handleClose = () => {
    resetLookupState();
    onClose();
  };

  const inputClass = isLowVision
    ? 'w-full rounded-2xl bg-black border-2 border-yellow-400 text-white placeholder:text-slate-400 px-5 py-4 text-lg font-bold outline-none focus:ring-4 focus:ring-yellow-300'
    : isPresbyopia
      ? 'w-full rounded-2xl bg-white border-2 border-slate-300 focus:border-[#1D4ED8] focus:ring-4 focus:ring-blue-100 text-slate-900 px-5 py-4 text-lg font-medium tracking-wide outline-none'
      : 'w-full rounded-2xl bg-white border-2 border-slate-300 focus:border-[#1D4ED8] focus:ring-4 focus:ring-blue-100 text-slate-900 px-4 py-3.5 text-base font-medium outline-none';

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div
        className={`w-full max-w-2xl max-h-[90vh] flex flex-col rounded-3xl shadow-2xl overflow-hidden ${
          isLowVision
            ? 'bg-black border-2 border-yellow-400 text-white'
            : 'bg-[#F8FAFC] border border-slate-200 text-slate-900'
        }`}
      >
        {/* 모달 상단 */}
        <div
          className={`border-b px-6 py-5 flex items-center justify-between gap-3 ${
            isLowVision
              ? 'bg-[#111111] border-yellow-400'
              : 'bg-white border-slate-200'
          }`}
        >
          <div>
            <h2
              id="status-modal-title"
              className={`text-xl sm:text-2xl font-extrabold ${
                isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
              }`}
            >
              민원 진행상태 조회
            </h2>
            <p
              className={`text-sm mt-0.5 ${
                isLowVision ? 'text-white' : 'text-slate-500'
              }`}
            >
              접수번호와 확인번호 4자리를 입력해 본인 민원만 안전하게 조회합니다.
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
            aria-label="진행상태 조회 창 닫기"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {/* 조회 전: 빈 조회 입력 폼 (목록 절대 미노출) */}
          {!matchedRecord ? (
            <form onSubmit={handleSearch} className="space-y-5">
              <div
                className={`rounded-2xl px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm ${
                  isLowVision
                    ? 'bg-[#111111] border border-yellow-400/70 text-yellow-200'
                    : 'bg-white border border-slate-200 text-slate-600'
                }`}
              >
                <Lock
                  className={`w-4 h-4 shrink-0 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                />
                <span>
                  개인정보 보호를 위해 전체 목록은 표시되지 않으며, 본인 접수번호와 확인번호 4자리가 일치할 때만 조회됩니다.
                </span>
              </div>

              <div>
                <label
                  htmlFor="lookup-receipt-id"
                  className={`block text-sm sm:text-base font-extrabold mb-2 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-slate-800'
                  }`}
                >
                  접수번호
                </label>
                <input
                  id="lookup-receipt-id"
                  type="text"
                  value={receiptInput}
                  onChange={(e) => {
                    setReceiptInput(e.target.value);
                    setNotFoundError(false);
                  }}
                  placeholder="예: EASY-2026-1234"
                  autoComplete="off"
                  className={`${inputClass} uppercase font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor="lookup-pin-last4"
                  className={`block text-sm sm:text-base font-extrabold mb-2 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-slate-800'
                  }`}
                >
                  확인번호 (4자리)
                </label>
                <input
                  id="lookup-pin-last4"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                    setNotFoundError(false);
                  }}
                  placeholder="연락처 뒤 4자리 또는 발급받은 확인번호"
                  autoComplete="new-password"
                  className={inputClass}
                />
              </div>

              {notFoundError && (
                <div
                  role="alert"
                  className={`rounded-2xl px-4 py-3.5 flex items-center gap-2.5 text-sm sm:text-base font-bold ${
                    isLowVision
                      ? 'bg-[#111111] border-2 border-yellow-400 text-[#FACC15]'
                      : 'bg-white border-2 border-slate-300 text-slate-900'
                  }`}
                >
                  <AlertCircle
                    className={`w-5 h-5 shrink-0 ${
                      isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                    }`}
                  />
                  <span>일치하는 민원 내역이 없습니다.</span>
                </div>
              )}

              <button
                type="submit"
                className={`w-full rounded-2xl font-extrabold text-lg sm:text-xl inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                  isLowVision
                    ? 'py-6 px-6 bg-[#FACC15] hover:bg-yellow-300 text-black border-4 border-white'
                    : 'py-5 px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-md'
                }`}
              >
                <Search className="w-6 h-6 shrink-0" />
                <span>진행상태 조회하기</span>
              </button>
            </form>
          ) : (
            /* 일치하는 민원 1건의 진행 단계 표시 (최소 정보만 노출) */
            <div
              className={`rounded-3xl p-6 sm:p-7 space-y-7 ${
                isLowVision
                  ? 'bg-[#111111] border-2 border-yellow-400'
                  : 'bg-white border border-slate-200'
              }`}
            >
              {/* 상단 최소 메타 정보 */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-sm font-extrabold font-mono ${
                        isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                      }`}
                    >
                      {matchedRecord.receiptId}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold ${
                        isLowVision
                          ? 'bg-[#FACC15] text-black'
                          : 'bg-blue-50 text-[#1D4ED8]'
                      }`}
                    >
                      {matchedRecord.category}
                    </span>
                  </div>
                  <h3
                    className={`text-xl sm:text-2xl font-extrabold ${
                      isLowVision ? 'text-white' : 'text-slate-900'
                    }`}
                  >
                    담당 부서: {matchedRecord.department}
                  </h3>
                  <p
                    className={`text-sm ${
                      isLowVision ? 'text-yellow-200' : 'text-slate-500'
                    }`}
                  >
                    접수 일시: {matchedRecord.createdAt}
                  </p>
                </div>

                <span
                  className={`px-3.5 py-1.5 rounded-full text-sm font-extrabold ${
                    isLowVision
                      ? 'bg-[#FACC15] text-black'
                      : 'bg-[#1D4ED8] text-white'
                  }`}
                >
                  {getStatusLabel(matchedRecord.statusStep)}
                </span>
              </div>

              {/* 1~4단계 시각적 프로그레스 바 */}
              <div className="space-y-4">
                <div
                  className={`h-3 w-full rounded-full overflow-hidden ${
                    isLowVision ? 'bg-slate-800' : 'bg-slate-100'
                  }`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      isLowVision ? 'bg-[#FACC15]' : 'bg-[#1D4ED8]'
                    }`}
                    style={{
                      width: `${
                        (matchedRecord.statusStep /
                          COMPLAINT_STATUS_STEPS.length) *
                        100
                      }%`,
                    }}
                  />
                </div>

                <ol className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {COMPLAINT_STATUS_STEPS.map((stepLabel, idx) => {
                    const stepNum = idx + 1;
                    const Icon = STEP_ICONS[idx];
                    const reached = stepNum <= matchedRecord.statusStep;
                    const isCurrent = stepNum === matchedRecord.statusStep;
                    return (
                      <li
                        key={stepLabel}
                        className={`rounded-2xl p-3.5 text-center border ${
                          isLowVision
                            ? isCurrent
                              ? 'border-yellow-400 bg-yellow-400/20'
                              : reached
                                ? 'border-yellow-400/60 bg-black'
                                : 'border-slate-700 bg-black opacity-50'
                            : isCurrent
                              ? 'border-[#1D4ED8] bg-blue-50/70'
                              : reached
                                ? 'border-slate-200 bg-white'
                                : 'border-slate-100 bg-slate-50 opacity-55'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-full mx-auto mb-2 flex items-center justify-center ${
                            isLowVision
                              ? reached
                                ? 'bg-[#FACC15] text-black'
                                : 'bg-slate-800 text-slate-400'
                              : reached
                                ? 'bg-[#1D4ED8] text-white'
                                : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <p
                          className={`text-[11px] font-bold ${
                            isLowVision ? 'text-yellow-200' : 'text-slate-400'
                          }`}
                        >
                          {stepNum}단계
                        </p>
                        <p
                          className={`text-xs sm:text-sm font-extrabold leading-tight mt-0.5 ${
                            isLowVision
                              ? reached
                                ? 'text-[#FACC15]'
                                : 'text-slate-400'
                              : reached
                                ? 'text-slate-900'
                                : 'text-slate-400'
                          }`}
                        >
                          {stepLabel}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              </div>

              {/* 하단 액션: 다른 민원 조회 + 시연용 단계 변경 */}
              <div
                className={`pt-5 border-t border-dashed flex flex-wrap items-center justify-between gap-3 ${
                  isLowVision ? 'border-yellow-400/40' : 'border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={resetLookupState}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                    isLowVision
                      ? 'bg-black border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400/20'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <RotateCcw className="w-4 h-4" />
                  다른 민원 조회
                </button>

                <button
                  type="button"
                  disabled={matchedRecord.statusStep >= 4}
                  onClick={handleAdvanceDemo}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                    isLowVision
                      ? 'border-2 border-yellow-400 bg-black text-[#FACC15] hover:bg-[#FACC15] hover:text-black'
                      : 'border border-slate-300 bg-[#F8FAFC] hover:border-[#1D4ED8] hover:text-[#1D4ED8] text-slate-600'
                  }`}
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  {matchedRecord.statusStep >= 4
                    ? '시연용: 처리 완료됨'
                    : '시연용: 다음 처리 단계로 변경'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
