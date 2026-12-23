import { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Eye,
  FlaskConical,
  Gift,
  LogOut,
  Printer,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import {
  COMPLAINT_STATUS_STEPS,
  type UserComplaintRecord,
  type VisionMode,
} from '../types/complaint';
import { getStatusLabel } from '../utils/storage';

interface MyComplaintsOverviewProps {
  records: UserComplaintRecord[];
  visionMode: VisionMode;
  inactivitySecondsLeft: number;
  onExit: () => void;
  onAdvanceStep: (receiptId: string) => void;
  onReprint: (record: UserComplaintRecord) => void;
}

const STEP_ICONS = [ClipboardCheck, UserCheck, Wrench, CheckCircle2];

export function MyComplaintsOverview({
  records,
  visionMode,
  inactivitySecondsLeft,
  onExit,
  onAdvanceStep,
  onReprint,
}: MyComplaintsOverviewProps) {
  const [detailReceiptId, setDetailReceiptId] = useState<string | null>(null);

  const isLowVision = visionMode === 'lowVision';
  const isPresbyopia = visionMode === 'presbyopia';

  const totalCount = records.length;
  const inProgressCount = records.filter((r) => r.statusStep < 4).length;
  const completedCount = records.filter((r) => r.statusStep === 4).length;
  const totalBenefitsCount = records.reduce(
    (sum, r) => sum + r.benefitsSummary.length,
    0,
  );

  const detailRecord = detailReceiptId
    ? records.find((r) => r.receiptId === detailReceiptId) ?? null
    : null;

  const summaryGridClass = isLowVision
    ? 'grid-cols-1 sm:grid-cols-2 gap-4'
    : isPresbyopia
      ? 'grid-cols-2 gap-4'
      : 'grid-cols-2 lg:grid-cols-4 gap-4';

  const summaryCards = [
    { label: '전체 접수', count: totalCount },
    { label: '처리 중', count: inProgressCount },
    { label: '처리 완료', count: completedCount },
    { label: '연계 혜택', count: totalBenefitsCount },
  ];

  return (
    <section
      aria-label="내 민원 오버뷰 대시보드"
      className="w-full max-w-5xl flex flex-col gap-8"
    >
      {/* 상단 타이틀 + 빨간 테두리 [조회 종료] 버튼 */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1
            className={`text-2xl sm:text-4xl font-extrabold ${
              isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
            }`}
          >
            내 민원 오버뷰
          </h1>
          <p
            className={`mt-1 text-sm sm:text-base flex items-center gap-1.5 ${
              isLowVision ? 'text-white' : 'text-slate-500'
            }`}
          >
            <Clock className="w-4 h-4 shrink-0" />
            <span>
              개인정보 보호를 위해{' '}
              <strong
                className={
                  isLowVision ? 'text-[#FACC15] tabular-nums' : 'text-[#1D4ED8] tabular-nums'
                }
              >
                {inactivitySecondsLeft}초
              </strong>
              간 미사용 시 자동으로 처음 화면으로 돌아갑니다.
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onExit}
          className={`inline-flex items-center gap-2 rounded-2xl font-extrabold text-base sm:text-lg transition-colors cursor-pointer shrink-0 ${
            isLowVision
              ? 'px-6 py-4 bg-black border-4 border-red-500 text-red-400 hover:bg-red-600 hover:text-white'
              : 'px-6 py-3.5 bg-white border-2 border-red-500 text-red-600 hover:bg-red-50 shadow-2xs'
          }`}
        >
          <LogOut className="w-5 h-5 shrink-0" />
          <span>조회 종료</span>
        </button>
      </div>

      {/* 상단 요약 카드 4개 */}
      <div className={`grid ${summaryGridClass}`}>
        {summaryCards.map((card) => (
          <div
            key={card.label}
            className={`rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-2 ${
              isLowVision
                ? 'bg-[#111111] border-2 border-yellow-400'
                : isPresbyopia
                  ? 'bg-white border-2 border-slate-200 shadow-2xs'
                  : 'bg-white border border-slate-200 shadow-2xs'
            }`}
          >
            <span
              className={`text-sm sm:text-base font-bold ${
                isLowVision ? 'text-yellow-200' : 'text-slate-500'
              }`}
            >
              {card.label}
            </span>
            <p
              className={`text-3xl sm:text-4xl font-extrabold tabular-nums ${
                isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
              }`}
            >
              {card.count}
              <span
                className={`text-lg sm:text-xl font-bold ml-1 ${
                  isLowVision ? 'text-white' : 'text-slate-700'
                }`}
              >
                건
              </span>
            </p>
          </div>
        ))}
      </div>

      {/* 민원 리스트 카드 */}
      <div className="space-y-4">
        {records.map((rec) => {
          const progressPct =
            (rec.statusStep / COMPLAINT_STATUS_STEPS.length) * 100;

          return (
            <article
              key={rec.receiptId}
              className={`rounded-3xl p-6 sm:p-7 flex flex-col justify-between gap-6 ${
                isLowVision
                  ? 'bg-[#111111] border-2 border-yellow-400'
                  : isPresbyopia
                    ? 'lg:flex-row lg:items-center bg-white border-2 border-slate-200 shadow-xs'
                    : 'lg:flex-row lg:items-center bg-white border border-slate-200 shadow-xs'
              }`}
            >
              {/* 좌측 정보 및 4단계 프로그레스 바 */}
              <div className="flex-1 min-w-0 space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                      isLowVision
                        ? 'bg-[#FACC15] text-black'
                        : 'bg-blue-50 text-[#1D4ED8]'
                    }`}
                  >
                    {rec.category}
                  </span>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-extrabold ${
                      isLowVision
                        ? 'bg-black border border-yellow-400 text-[#FACC15]'
                        : 'bg-[#1D4ED8] text-white'
                    }`}
                  >
                    {getStatusLabel(rec.statusStep)}
                  </span>
                  <span
                    className={`text-xs font-mono font-bold ${
                      isLowVision ? 'text-yellow-200' : 'text-slate-400'
                    }`}
                  >
                    {rec.receiptId}
                  </span>
                </div>

                <div>
                  <h2
                    className={`text-xl sm:text-2xl font-extrabold leading-snug ${
                      isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
                    }`}
                  >
                    {rec.title}
                  </h2>
                  <p
                    className={`mt-1 text-sm sm:text-base ${
                      isLowVision ? 'text-white' : 'text-slate-600'
                    }`}
                  >
                    담당 부서: <strong>{rec.department}</strong> · 접수일시:{' '}
                    {rec.createdAt}
                  </p>
                </div>

                {/* 4단계 진행 프로그레스 바 */}
                <div className="space-y-2.5 pt-1">
                  <div
                    className={`h-2.5 w-full rounded-full overflow-hidden ${
                      isLowVision ? 'bg-slate-800' : 'bg-slate-100'
                    }`}
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        isLowVision ? 'bg-[#FACC15]' : 'bg-[#1D4ED8]'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div
                    className={`grid gap-1.5 text-center ${
                      isLowVision ? 'grid-cols-2 sm:grid-cols-4 gap-2' : 'grid-cols-4'
                    }`}
                  >
                    {COMPLAINT_STATUS_STEPS.map((label, idx) => {
                      const stepNum = idx + 1;
                      const reached = stepNum <= rec.statusStep;
                      return (
                        <span
                          key={label}
                          className={`text-xs sm:text-sm font-bold leading-tight ${
                            isLowVision
                              ? reached
                                ? 'text-[#FACC15]'
                                : 'text-slate-500'
                              : reached
                                ? 'text-[#1D4ED8]'
                                : 'text-slate-400'
                          }`}
                        >
                          {idx > 0 && !isLowVision ? '→ ' : ''}
                          {label}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {/* 연계 혜택 요약 */}
                <div
                  className={`pt-3 border-t flex items-start gap-2 text-sm ${
                    isLowVision
                      ? 'border-yellow-400/40 text-white'
                      : 'border-slate-100 text-slate-600'
                  }`}
                >
                  <Gift
                    className={`w-4 h-4 shrink-0 mt-1 ${
                      isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                    }`}
                  />
                  <div>
                    <span
                      className={`font-bold mr-1.5 ${
                        isLowVision ? 'text-yellow-300' : 'text-slate-700'
                      }`}
                    >
                      연계 혜택:
                    </span>
                    <span>
                      {rec.benefitsSummary.length > 0
                        ? rec.benefitsSummary.join(', ')
                        : '해당 없음 (신속 민원 처리)'}
                    </span>
                  </div>
                </div>
              </div>

              {/* 우측 액션 버튼 2개: [상세 보기] & [서류 재출력] */}
              <div
                className={`flex shrink-0 gap-3 ${
                  isLowVision
                    ? 'flex-col sm:flex-row w-full'
                    : 'flex-row lg:flex-col w-full lg:w-44'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setDetailReceiptId(rec.receiptId)}
                  className={`flex-1 rounded-2xl font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    isLowVision
                      ? 'py-4 px-5 bg-[#FACC15] hover:bg-yellow-300 text-black'
                      : 'py-3.5 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                  }`}
                >
                  <Eye className="w-4 h-4 shrink-0" />
                  <span>상세 보기</span>
                </button>

                <button
                  type="button"
                  onClick={() => onReprint(rec)}
                  className={`flex-1 rounded-2xl font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    isLowVision
                      ? 'py-4 px-5 bg-black border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400/20'
                      : 'py-3.5 px-4 bg-white border-2 border-slate-300 hover:border-[#1D4ED8] text-slate-800 hover:text-[#1D4ED8]'
                  }`}
                >
                  <Printer className="w-4 h-4 shrink-0" />
                  <span>서류 재출력</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {/* 상세 보기 모달 (시연용: 다음 처리 단계로 변경 포함) */}
      {detailRecord && (
        <div
          className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="complaint-detail-modal-title"
        >
          <div
            className={`w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl shadow-2xl ${
              isLowVision
                ? 'bg-[#111111] border-2 border-yellow-400 text-white'
                : 'bg-white border border-slate-200 text-slate-900'
            }`}
          >
            <div
              className={`sticky top-0 border-b px-6 py-5 flex items-center justify-between gap-3 ${
                isLowVision
                  ? 'bg-black border-yellow-400'
                  : 'bg-white border-slate-100'
              }`}
            >
              <div>
                <span
                  className={`text-xs font-mono font-extrabold ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                >
                  {detailRecord.receiptId} · {detailRecord.category}
                </span>
                <h3
                  id="complaint-detail-modal-title"
                  className={`text-xl sm:text-2xl font-extrabold mt-0.5 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
                  }`}
                >
                  {detailRecord.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailReceiptId(null)}
                className={`p-2.5 rounded-full transition-colors cursor-pointer shrink-0 ${
                  isLowVision
                    ? 'text-[#FACC15] border-2 border-yellow-400 hover:bg-[#FACC15] hover:text-black'
                    : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                }`}
                aria-label="상세 보기 닫기"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm sm:text-base">
                <div
                  className={`rounded-2xl p-4 ${
                    isLowVision
                      ? 'bg-black border border-yellow-400/60'
                      : 'bg-[#F8FAFC] border border-slate-200'
                  }`}
                >
                  <span
                    className={`block text-xs font-bold ${
                      isLowVision ? 'text-yellow-300' : 'text-slate-500'
                    }`}
                  >
                    담당 부서
                  </span>
                  <strong className="mt-1 block">
                    {detailRecord.department}
                  </strong>
                </div>
                <div
                  className={`rounded-2xl p-4 ${
                    isLowVision
                      ? 'bg-black border border-yellow-400/60'
                      : 'bg-[#F8FAFC] border border-slate-200'
                  }`}
                >
                  <span
                    className={`block text-xs font-bold ${
                      isLowVision ? 'text-yellow-300' : 'text-slate-500'
                    }`}
                  >
                    접수 일시
                  </span>
                  <strong className="mt-1 block">
                    {detailRecord.createdAt}
                  </strong>
                </div>
              </div>

              {/* 4단계 상세 스텝 */}
              <ol
                className={`grid gap-2.5 ${
                  isLowVision
                    ? 'grid-cols-1 sm:grid-cols-2 gap-3'
                    : 'grid-cols-2 sm:grid-cols-4'
                }`}
              >
                {COMPLAINT_STATUS_STEPS.map((stepLabel, idx) => {
                  const stepNum = idx + 1;
                  const Icon = STEP_ICONS[idx];
                  const reached = stepNum <= detailRecord.statusStep;
                  const isCurrent = stepNum === detailRecord.statusStep;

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
                        className={`text-xs font-bold ${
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

              {/* 연계 혜택 요약 */}
              <div
                className={`rounded-2xl p-4 space-y-2 ${
                  isLowVision
                    ? 'bg-black border border-yellow-400/70'
                    : 'bg-[#F8FAFC] border border-slate-200'
                }`}
              >
                <p
                  className={`text-sm font-extrabold flex items-center gap-1.5 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-slate-800'
                  }`}
                >
                  <Gift className="w-4 h-4" />
                  <span>연계 추천 혜택 요약</span>
                </p>
                {detailRecord.benefitsSummary.length > 0 ? (
                  <ul className="list-disc pl-5 text-sm sm:text-base space-y-1">
                    {detailRecord.benefitsSummary.map((b, i) => (
                      <li key={`${b}-${i}`}>{b}</li>
                    ))}
                  </ul>
                ) : (
                  <p
                    className={`text-sm ${
                      isLowVision ? 'text-yellow-200' : 'text-slate-500'
                    }`}
                  >
                    해당 없음 (담당 부서 신속 민원 처리 대상)
                  </p>
                )}
              </div>

              {/* 하단 액션: 서류 재출력 + 시연용 다음 단계 변경 */}
              <div
                className={`pt-4 border-t border-dashed flex flex-wrap items-center justify-between gap-3 ${
                  isLowVision ? 'border-yellow-400/40' : 'border-slate-200'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onReprint(detailRecord)}
                  className={`inline-flex items-center gap-2 px-5 py-3 rounded-xl font-extrabold text-sm sm:text-base transition-colors cursor-pointer ${
                    isLowVision
                      ? 'bg-[#FACC15] hover:bg-yellow-300 text-black'
                      : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                  }`}
                >
                  <Printer className="w-4 h-4" />
                  <span>서류 재출력</span>
                </button>

                <button
                  type="button"
                  disabled={detailRecord.statusStep >= 4}
                  onClick={() => onAdvanceStep(detailRecord.receiptId)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                    isLowVision
                      ? 'border-2 border-yellow-400 bg-black text-[#FACC15] hover:bg-[#FACC15] hover:text-black'
                      : 'border border-slate-300 bg-[#F8FAFC] hover:border-[#1D4ED8] hover:text-[#1D4ED8] text-slate-600'
                  }`}
                >
                  <FlaskConical className="w-4 h-4" />
                  <span>
                    {detailRecord.statusStep >= 4
                      ? '시연용: 처리 완료됨'
                      : '시연용: 다음 처리 단계로 변경'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
