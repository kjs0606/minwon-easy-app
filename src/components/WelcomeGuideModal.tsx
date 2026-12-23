import { useEffect } from 'react';
import {
  CheckCircle2,
  Eye,
  FileText,
  Gift,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { VisionMode } from '../types/complaint';

interface WelcomeGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  visionMode: VisionMode;
}

const GUIDE_ITEMS = [
  {
    icon: FileText,
    title: '말로 끝내는 실제 공문서 작성',
    description:
      '사투리나 일상어로 말하면 동사무소 팀별 실제 법정 서식(복지·전입/민원·생활불편)으로 자동 정리해 A4로 출력합니다.',
  },
  {
    icon: Gift,
    title: '실시간 복지 혜택 & 구비서류 확인',
    description:
      '보조금24 공공데이터와 연동해 놓치기 쉬운 지원 혜택과 방문 시 챙겨야 할 구비서류를 한 번에 알려드립니다.',
  },
  {
    icon: Eye,
    title: '시력 맞춤 화면 & 신분증 자동 입력',
    description:
      '기본·노안·저시력(고대비) 화면과 느린 음성 안내를 지원하며, 웹캠에 신분증을 대면 인적사항이 자동으로 채워집니다.',
  },
  {
    icon: ShieldCheck,
    title: '간편한 진행상태 조회 & 안심 보안',
    description:
      '이름·생년월일·비밀번호로 내 민원 현황을 다시 볼 수 있으며, 개인정보는 외부로 전송되지 않고 이용 후 자동 초기화됩니다.',
  },
] as const;

export function WelcomeGuideModal({
  isOpen,
  onClose,
  visionMode,
}: WelcomeGuideModalProps) {
  const isLowVision = visionMode === 'lowVision';
  const isPresbyopia = visionMode === 'presbyopia';

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-guide-modal-title"
      aria-describedby="welcome-guide-modal-desc"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl shadow-2xl ${
          isLowVision
            ? 'bg-[#111111] border-2 border-yellow-400 text-white'
            : 'bg-white border border-slate-200 text-slate-900'
        }`}
      >
        {/* 모달 상단 헤더 */}
        <div
          className={`sticky top-0 z-20 border-b px-6 sm:px-8 py-5 flex items-start justify-between gap-4 ${
            isLowVision
              ? 'bg-black border-yellow-400'
              : 'bg-white border-slate-100'
          }`}
        >
          <div>
            <h2
              id="welcome-guide-modal-title"
              className={`text-xl sm:text-2xl font-extrabold leading-snug ${
                isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
              }`}
            >
              민원 EASY, 여기까지 도와드려요
            </h2>
            <p
              id="welcome-guide-modal-desc"
              className={`mt-1 text-sm sm:text-base leading-relaxed ${
                isLowVision ? 'text-white' : 'text-slate-500'
              }`}
            >
              복잡한 행정 용어나 서류 양식을 몰라도 편하게 이용해 보세요.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`p-2.5 rounded-full transition-colors cursor-pointer shrink-0 ${
              isLowVision
                ? 'text-[#FACC15] border-2 border-yellow-400 hover:bg-[#FACC15] hover:text-black'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
            }`}
            aria-label="지원 기능 안내 닫기"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* 4개 핵심 지원 범위 요약 카드 (2×2 그리드, 저시력 모드 시 1열) */}
        <div className="p-6 sm:p-8 space-y-6">
          <div
            className={`grid gap-4 ${
              isLowVision ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {GUIDE_ITEMS.map(({ icon: Icon, title, description }) => (
              <div
                key={title}
                className={`rounded-2xl p-5 sm:p-6 flex flex-col gap-3 ${
                  isLowVision
                    ? 'bg-black border-2 border-yellow-400'
                    : isPresbyopia
                      ? 'bg-[#F8FAFC] border-2 border-slate-200'
                      : 'bg-[#F8FAFC] border border-slate-200/90'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isLowVision
                        ? 'bg-[#FACC15] text-black'
                        : 'bg-blue-100 text-[#1D4ED8]'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3
                    className={`text-base sm:text-lg font-extrabold leading-snug ${
                      isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
                    }`}
                  >
                    {title}
                  </h3>
                </div>

                <p
                  className={`text-sm sm:text-base leading-relaxed ${
                    isLowVision ? 'text-white' : 'text-slate-600'
                  }`}
                >
                  {description}
                </p>
              </div>
            ))}
          </div>

          {/* 하단 대형 확인 버튼 */}
          <div className="pt-1">
            <button
              type="button"
              onClick={onClose}
              className={`w-full rounded-2xl font-extrabold text-lg sm:text-xl inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer focus:outline-none ${
                isLowVision
                  ? 'py-6 px-6 bg-[#FACC15] hover:bg-yellow-300 text-black border-4 border-white focus-visible:ring-4 focus-visible:ring-yellow-300'
                  : 'py-5 px-6 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-md focus-visible:ring-4 focus-visible:ring-blue-300'
              }`}
            >
              <CheckCircle2 className="w-6 h-6 shrink-0" />
              <span>확인했어요, 바로 시작하기</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
