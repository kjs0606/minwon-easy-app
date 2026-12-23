import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  HelpCircle,
  Loader2,
  Mic,
  MicOff,
  Printer,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { KioskDemoModal } from './components/KioskDemoModal';
import { StatusModal } from './components/StatusModal';
import { ApplicantInfoModal } from './components/ApplicantInfoModal';
import { MyComplaintsOverview } from './components/MyComplaintsOverview';
import { PrintableOfficialForm } from './components/PrintableOfficialForm';
import { WelcomeGuideModal } from './components/WelcomeGuideModal';
import {
  CORE_COMPLAINTS_CATALOG,
  QUICK_ACCESS_COMPLAINTS,
  type QuickAccessComplaintCard,
} from './data/coreComplaints';
import { useSpeech } from './hooks/useSpeech';
import {
  analyzeComplaintConversation,
  ApiKeyMissingError,
  isAiAvailable,
  isSubstantiveUtterance,
} from './services/geminiService';
import {
  advanceUserComplaintStep,
  formatKoreanDateTime,
  generateReceiptId,
  generateUserLookupKey,
  purgeLegacyComplaintStorage,
  resolveLookupPin4,
  saveUserComplaintRecord,
} from './utils/storage';
import type {
  BenefitDataSource,
  BenefitItem,
  ChatMessage,
  ComplaintDocument,
  EphemeralApplicantInfo,
  RequiredDocumentGuide,
  UserComplaintRecord,
  VisionMode,
} from './types/complaint';

type KioskStep = 'idle' | 'listening' | 'summary' | 'complete' | 'overview';

const COMPLETE_AUTO_RETURN_SECONDS = 10;
const INACTIVITY_AUTO_RESET_SECONDS = 60;
const WELCOME_GUIDE_DISMISSED_KEY = 'minwon_easy_welcome_guide_dismissed';

const EMPTY_APPLICANT_INFO: EphemeralApplicantInfo = {
  name: '',
  rrnFront: '',
  rrnBack: '',
  phone: '',
  lookupPin: '',
};

const VISION_MODE_OPTIONS: { mode: VisionMode; label: string }[] = [
  { mode: 'default', label: '기본' },
  { mode: 'presbyopia', label: '노안' },
  { mode: 'lowVision', label: '저시력' },
];

function resolveRequiredDocuments(
  fromAi: RequiredDocumentGuide[],
  department: string,
  title: string,
): RequiredDocumentGuide[] {
  if (fromAi.length > 0) return fromAi;

  const matched = CORE_COMPLAINTS_CATALOG.find(
    (item) =>
      department.includes(item.department.split(' ')[0]) ||
      item.keywords.some((kw) => title.includes(kw)),
  );

  if (!matched) {
    return [
      {
        name: '본인 신분증',
        requirement: '필수',
        whereToGet: '주민등록증·운전면허증 등 신분증을 지참해 주세요.',
        channelType: '직접 지참',
      },
    ];
  }

  return matched.required_documents.map((docText) => ({
    name: docText,
    requirement: docText.includes('없음')
      ? '서류 불필요'
      : docText.includes('선택')
        ? '선택'
        : '필수',
    whereToGet: docText.includes('없음')
      ? '별도 구비서류 없이 바로 처리됩니다.'
      : '가까운 행정복지센터(동사무소) 또는 정부24(gov.kr)에서 발급·안내받으실 수 있습니다.',
    channelType: docText.includes('없음') ? '별도 서류 없음' : '온라인·방문',
  }));
}

function inferComplaintCategory(department: string, title: string): string {
  const matched = CORE_COMPLAINTS_CATALOG.find(
    (item) =>
      department.includes(item.department.split(' ')[0]) ||
      item.keywords.some((kw) => title.includes(kw)),
  );
  if (matched) return matched.category;
  if (department.includes('복지')) return '복지지원';
  if (department.includes('민원')) return '행정서류';
  if (department.includes('환경') || department.includes('건설')) {
    return '생활불편';
  }
  return '일반민원';
}

export function App() {
  const [step, setStep] = useState<KioskStep>('idle');
  const [visionMode, setVisionMode] = useState<VisionMode>('default');

  // 모달 상태
  const [welcomeGuideOpen, setWelcomeGuideOpen] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(WELCOME_GUIDE_DISMISSED_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [applicantModalOpen, setApplicantModalOpen] = useState(false);
  const [hasApiKey, setHasApiKey] = useState<boolean>(() =>
    Boolean(isAiAvailable()),
  );

  // 대화 및 분석 상태 (자막형 UI)
  const [conversation, setConversation] = useState<ChatMessage[]>([]);
  const [currentSubtitle, setCurrentSubtitle] = useState<string>(
    '편하게 말씀해 주세요.',
  );
  const [activeQuickCard, setActiveQuickCard] =
    useState<QuickAccessComplaintCard | null>(null);
  const [aiQuickReplies, setAiQuickReplies] = useState<string[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [needsApiKeyError, setNeedsApiKeyError] = useState(false);

  // 3단계(요약) & 4단계(완료) 데이터
  const [draftDocument, setDraftDocument] = useState<ComplaintDocument | null>(
    null,
  );
  const [draftCategory, setDraftCategory] = useState<string>('일반민원');
  const [requiredDocuments, setRequiredDocuments] = useState<
    RequiredDocumentGuide[]
  >([]);
  const [recommendedBenefits, setRecommendedBenefits] = useState<BenefitItem[]>(
    [],
  );
  const [benefitSource, setBenefitSource] =
    useState<BenefitDataSource>('local');
  const [completedReceiptNumber, setCompletedReceiptNumber] =
    useState<string>('');
  const [completedHasLookupKey, setCompletedHasLookupKey] = useState(false);
  const [countdown, setCountdown] = useState<number>(
    COMPLETE_AUTO_RETURN_SECONDS,
  );

  // '내 민원 오버뷰' 인증 상태 (조회 종료 또는 60초 미사용 시 즉시 초기화)
  const [overviewUserKey, setOverviewUserKey] = useState<string>('');
  const [overviewRecords, setOverviewRecords] = useState<UserComplaintRecord[]>(
    [],
  );
  const [inactivitySecondsLeft, setInactivitySecondsLeft] = useState<number>(
    INACTIVITY_AUTO_RESET_SECONDS,
  );

  // A4 인쇄 전용 페이로드 (applicantInfo는 인쇄 직후 즉시 빈 문자열로 초기화)
  const [printPayload, setPrintPayload] = useState<{
    document: ComplaintDocument | null;
    benefits: BenefitItem[];
    requiredDocuments: RequiredDocumentGuide[];
    applicantInfo: EphemeralApplicantInfo;
    benefitSource: BenefitDataSource;
  }>({
    document: null,
    benefits: [],
    requiredDocuments: [],
    applicantInfo: EMPTY_APPLICANT_INFO,
    benefitSource: 'local',
  });

  useEffect(() => {
    purgeLegacyComplaintStorage();
  }, []);

  const conversationRef = useRef<ChatMessage[]>([]);
  useEffect(() => {
    conversationRef.current = conversation;
  }, [conversation]);

  const isAnalyzingRef = useRef(isAnalyzing);
  useEffect(() => {
    isAnalyzingRef.current = isAnalyzing;
  }, [isAnalyzing]);

  // 3단계 시력 맞춤 모드 루트 클래스 동기화
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove(
      'vision-default',
      'vision-presbyopia',
      'vision-low-vision',
    );
    if (visionMode === 'presbyopia') {
      root.classList.add('vision-presbyopia');
    } else if (visionMode === 'lowVision') {
      root.classList.add('vision-low-vision');
    } else {
      root.classList.add('vision-default');
    }
  }, [visionMode]);

  const refreshApiKeyState = useCallback(() => {
    const valid = Boolean(isAiAvailable());
    setHasApiKey(valid);
    if (valid) {
      setNeedsApiKeyError(false);
    }
  }, []);

  const speakRef = useRef<(text: string, force?: boolean) => void>(() => {});
  const stopSpeakingRef = useRef<() => void>(() => {});
  const stopListeningRef = useRef<() => void>(() => {});

  const handleUtterance = useCallback(
    async (
      rawText: string,
      forceGenerateDocument = false,
      preferredCategory?: string,
    ) => {
      const trimmed = rawText.trim();
      if (!trimmed && !forceGenerateDocument) return;
      if (isAnalyzingRef.current) return;

      setStep('listening');
      setErrorText(null);
      setNeedsApiKeyError(false);

      const nextHistory: ChatMessage[] = trimmed
        ? [
            ...conversationRef.current,
            {
              id: `user-${Date.now()}`,
              role: 'user',
              text: trimmed,
              timestamp: formatKoreanDateTime(),
            },
          ]
        : [...conversationRef.current];

      if (trimmed) {
        setConversation(nextHistory);
        conversationRef.current = nextHistory;
      }

      setIsAnalyzing(true);
      isAnalyzingRef.current = true;

      try {
        const result = await analyzeComplaintConversation(
          nextHistory,
          forceGenerateDocument,
        );

        const assistantEntry: ChatMessage = {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          text: result.assistantReply,
          timestamp: formatKoreanDateTime(),
        };

        const updatedHistory = [...nextHistory, assistantEntry];
        setConversation(updatedHistory);
        conversationRef.current = updatedHistory;

        setCurrentSubtitle(result.assistantReply);

        if (result.status === 'ready') {
          const receiptNumber = generateReceiptId();
          const resolvedTitle = result.document.title || '생활 민원 처리 요청';
          const resolvedDept = result.document.department || '민원봉사과';
          const resolvedDocs = resolveRequiredDocuments(
            result.requiredDocuments,
            resolvedDept,
            resolvedTitle,
          );
          const resolvedCategory =
            preferredCategory ||
            inferComplaintCategory(resolvedDept, resolvedTitle);

          const finalizedDraft: ComplaintDocument = {
            receiptNumber,
            title: resolvedTitle,
            department: resolvedDept,
            location: result.document.location || '거주지 관할 행정복지센터',
            content: result.document.content || trimmed,
            submittedAt: formatKoreanDateTime(new Date()),
          };

          setActiveQuickCard(null);
          setAiQuickReplies([]);
          setDraftCategory(resolvedCategory);
          setDraftDocument(finalizedDraft);
          setRequiredDocuments(resolvedDocs);
          setRecommendedBenefits(result.benefits);
          setBenefitSource(result.benefitSource);
          setStep('summary');
          speakRef.current(result.assistantReply, true);
        } else {
          if (result.requiredDocuments.length > 0) {
            setRequiredDocuments(result.requiredDocuments);
          }
          setAiQuickReplies(result.suggestedQuickReplies.slice(0, 3));
          setStep('listening');
          speakRef.current(result.assistantReply, true);
        }
      } catch (err: unknown) {
        if (err instanceof ApiKeyMissingError) {
          setNeedsApiKeyError(true);
          const msg =
            'API 키가 설정되지 않았습니다. 우측 상단 설정에서 키를 입력해 주세요.';
          setErrorText(msg);
          setCurrentSubtitle(msg);
        } else {
          const msg =
            err instanceof Error
              ? err.message
              : '잠시 오류가 발생했습니다. 다시 말씀해 주세요.';
          setErrorText(msg);
          setCurrentSubtitle(msg);
        }
      } finally {
        setIsAnalyzing(false);
        isAnalyzingRef.current = false;
      }
    },
    [],
  );

  const {
    isListening,
    interimTranscript,
    micError,
    clearMicError,
    startListening,
    stopListening,
    toggleListening,
    speak,
    stopSpeaking,
  } = useSpeech({
    ttsEnabled: true,
    onFinalTranscript: (spokenText) => {
      setActiveQuickCard(null);
      void handleUtterance(spokenText);
    },
  });

  useEffect(() => {
    speakRef.current = speak;
    stopSpeakingRef.current = stopSpeaking;
    stopListeningRef.current = stopListening;
  }, [speak, stopSpeaking, stopListening]);

  const handleSelectVisionMode = (nextMode: VisionMode) => {
    setVisionMode(nextMode);
    if (nextMode === 'lowVision') {
      speak('저시력 고대비 모드로 변경되었습니다', true);
    }
  };

  const handleCloseWelcomeGuide = useCallback(() => {
    setWelcomeGuideOpen(false);
    try {
      sessionStorage.setItem(WELCOME_GUIDE_DISMISSED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  // 처음으로 완전 초기화 (오버뷰 상태, 세션, 모든 개인정보 즉시 초기화)
  const resetToIdle = useCallback(
    (options?: { reopenWelcomeGuide?: boolean }) => {
      stopListeningRef.current();
      stopSpeakingRef.current();
      clearMicError();
      setApplicantModalOpen(false);
      setStatusModalOpen(false);
      setStep('idle');
      setConversation([]);
      conversationRef.current = [];
      setCurrentSubtitle('편하게 말씀해 주세요.');
      setActiveQuickCard(null);
      setAiQuickReplies([]);
      setErrorText(null);
      setNeedsApiKeyError(false);
      setDraftDocument(null);
      setDraftCategory('일반민원');
      setRequiredDocuments([]);
      setRecommendedBenefits([]);
      setBenefitSource('local');
      setCompletedReceiptNumber('');
      setCompletedHasLookupKey(false);
      setOverviewUserKey('');
      setOverviewRecords([]);
      setPrintPayload({
        document: null,
        benefits: [],
        requiredDocuments: [],
        applicantInfo: EMPTY_APPLICANT_INFO,
        benefitSource: 'local',
      });
      setCountdown(COMPLETE_AUTO_RETURN_SECONDS);
      setInactivitySecondsLeft(INACTIVITY_AUTO_RESET_SECONDS);

      if (options?.reopenWelcomeGuide) {
        try {
          sessionStorage.removeItem(WELCOME_GUIDE_DISMISSED_KEY);
        } catch {
          // ignore storage errors
        }
        setWelcomeGuideOpen(true);
      }
    },
    [clearMicError],
  );

  const handleResetToIdle = useCallback(() => {
    resetToIdle();
  }, [resetToIdle]);

  // 4단계 완료 화면: 10초 카운트다운 후 자동 1단계 복귀
  useEffect(() => {
    if (step !== 'complete') return;

    setCountdown(COMPLETE_AUTO_RETURN_SECONDS);
    const intervalId = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [step]);

  useEffect(() => {
    if (step === 'complete' && countdown === 0) {
      handleResetToIdle();
    }
  }, [step, countdown, handleResetToIdle]);

  // 60초 미사용 자동 초기화 타이머 (오버뷰 화면 포함, idle 및 complete 제외 모든 활성 세션에 동작)
  const shouldTrackInactivity =
    step === 'overview' ||
    step === 'listening' ||
    step === 'summary' ||
    statusModalOpen ||
    applicantModalOpen;

  useEffect(() => {
    if (!shouldTrackInactivity) {
      setInactivitySecondsLeft(INACTIVITY_AUTO_RESET_SECONDS);
      return;
    }

    setInactivitySecondsLeft(INACTIVITY_AUTO_RESET_SECONDS);

    const resetTimer = () => {
      setInactivitySecondsLeft(INACTIVITY_AUTO_RESET_SECONDS);
    };

    const events: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
      'wheel',
    ];
    events.forEach((evt) =>
      window.addEventListener(evt, resetTimer, { passive: true }),
    );

    const intervalId = window.setInterval(() => {
      setInactivitySecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
      window.clearInterval(intervalId);
    };
  }, [shouldTrackInactivity, step]);

  useEffect(() => {
    if (shouldTrackInactivity && inactivitySecondsLeft === 0) {
      resetToIdle({ reopenWelcomeGuide: true });
    }
  }, [shouldTrackInactivity, inactivitySecondsLeft, resetToIdle]);

  // 1단계 거대 마이크 버튼 클릭
  const handleStartFromIdle = () => {
    clearMicError();
    setErrorText(null);
    setNeedsApiKeyError(false);
    setActiveQuickCard(null);
    setAiQuickReplies([]);
    setCurrentSubtitle('편하게 말씀해 주세요.');
    setStep('listening');
    startListening();
  };

  // 1단계 자주 찾는 민원 카드 클릭
  const handleSelectQuickCard = (card: QuickAccessComplaintCard) => {
    stopListening();
    stopSpeaking();
    clearMicError();
    setErrorText(null);
    setNeedsApiKeyError(false);

    const initialHistory: ChatMessage[] = [
      {
        id: `user-card-${Date.now()}`,
        role: 'user',
        text: `[선택한 민원: ${card.catalogItem.title}] ${card.initialPromptText}`,
        timestamp: formatKoreanDateTime(),
      },
      {
        id: `assistant-card-${Date.now() + 1}`,
        role: 'assistant',
        text: card.subtitleQuestion,
        timestamp: formatKoreanDateTime(),
      },
    ];

    setConversation(initialHistory);
    conversationRef.current = initialHistory;
    setActiveQuickCard(card);
    setDraftCategory(card.category);
    setAiQuickReplies([]);
    setCurrentSubtitle(card.subtitleQuestion);
    setStep('listening');
    speak(`${card.displayTitle}. ${card.subtitleQuestion}`, true);
  };

  // 2단계 간편 선택 버튼 클릭
  const handleSelectQuickChoice = (choiceText: string) => {
    const selectedCategory = activeQuickCard?.category;
    const isCardChoice = Boolean(activeQuickCard);
    setActiveQuickCard(null);
    setAiQuickReplies([]);
    void handleUtterance(choiceText, isCardChoice, selectedCategory);
  };

  // 3단계 [서류 출력 및 접수하기] -> 신청인 정보 입력 모달 열기
  const handleOpenApplicantModal = () => {
    if (!draftDocument) return;
    setApplicantModalOpen(true);
  };

  // 인적사항 입력 완료 또는 수기 건너뛰기 후:
  // 1) 성명 + 생년월일 6자리 + 비밀번호 4자리(미입력 시 연락처 뒤 4자리)를 SHA-256 단방향 해시(userKey) 변환
  // 2) localStorage에 원본 개인정보 없이 userKey + 민원 요약만 저장
  // 3) 일회성 메모리로 A4 출력 후 즉시 개인정보 상태 초기화 -> 4단계 완료 화면 전환
  const executeSubmitAndPrint = async (
    ephemeralApplicant: EphemeralApplicantInfo,
  ) => {
    if (!draftDocument) return;

    const nowFormatted = formatKoreanDateTime(new Date());
    const resolvedPin4 = resolveLookupPin4(
      ephemeralApplicant.lookupPin,
      ephemeralApplicant.phone,
    );
    let userKey = '';
    try {
      userKey = await generateUserLookupKey(
        ephemeralApplicant.name,
        ephemeralApplicant.rrnFront,
        resolvedPin4,
      );
    } catch {
      userKey = '';
    }

    if (userKey) {
      const record: UserComplaintRecord = {
        userKey,
        receiptId: draftDocument.receiptNumber,
        category:
          draftCategory ||
          inferComplaintCategory(draftDocument.department, draftDocument.title),
        title: draftDocument.title,
        department: draftDocument.department,
        createdAt: nowFormatted,
        statusStep: 1,
        benefitsSummary: recommendedBenefits
          .map((b) => b.name)
          .filter(Boolean)
          .slice(0, 3),
      };
      saveUserComplaintRecord(record);
    }

    const docForPrint: ComplaintDocument = {
      ...draftDocument,
      submittedAt: nowFormatted,
    };

    setCompletedReceiptNumber(docForPrint.receiptNumber);
    setCompletedHasLookupKey(Boolean(userKey));
    setApplicantModalOpen(false);

    // 인쇄 직전 메모리에만 일시적으로 인적사항 반영
    setPrintPayload({
      document: docForPrint,
      benefits: recommendedBenefits,
      requiredDocuments,
      applicantInfo: {
        name: ephemeralApplicant.name,
        rrnFront: ephemeralApplicant.rrnFront,
        rrnBack: ephemeralApplicant.rrnBack,
        phone: ephemeralApplicant.phone,
        lookupPin: '',
      },
      benefitSource,
    });

    const clearEphemeralPii = () => {
      setPrintPayload((prev) => ({
        ...prev,
        applicantInfo: EMPTY_APPLICANT_INFO,
      }));
    };

    const handleAfterPrint = () => {
      clearEphemeralPii();
      window.removeEventListener('afterprint', handleAfterPrint);
    };
    window.addEventListener('afterprint', handleAfterPrint);

    window.setTimeout(() => {
      window.print();
      clearEphemeralPii();
      window.removeEventListener('afterprint', handleAfterPrint);
      setStep('complete');
      speak(
        `접수가 완료되었습니다. 접수번호는 ${docForPrint.receiptNumber}입니다. 아래에서 출력된 서류를 챙겨주세요.`,
        true,
      );
    }, 150);
  };

  // 조회 로그인 성공 -> '내 민원 오버뷰' 화면 진입
  const handleOverviewAuthenticated = (
    userKey: string,
    records: UserComplaintRecord[],
  ) => {
    setStatusModalOpen(false);
    setOverviewUserKey(userKey);
    setOverviewRecords(records);
    setStep('overview');
    speak(`총 ${records.length}건의 민원 기록을 불러왔습니다.`, true);
  };

  // 오버뷰 상세 모달 내 [시연용: 다음 처리 단계로 변경]
  const handleAdvanceOverviewStep = (receiptId: string) => {
    if (!overviewUserKey) return;
    const updated = advanceUserComplaintStep(receiptId, overviewUserKey);
    setOverviewRecords(updated);
  };

  // 오버뷰 카드 내 [서류 재출력] (개인정보 원본 미저장 원칙 준수 -> 수기 작성용 빈칸으로 출력)
  const handleReprintFromOverview = (record: UserComplaintRecord) => {
    const reprintDoc: ComplaintDocument = {
      receiptNumber: record.receiptId,
      title: record.title,
      department: record.department,
      location: '관할 행정복지센터 접수 확인본',
      content: `접수번호 ${record.receiptId}(${record.category})로 정상 접수된 민원 확인서입니다.\n담당 부서(${record.department})에서 접수 내용에 따라 순차적으로 처리하고 있습니다.`,
      submittedAt: record.createdAt,
    };

    const reprintBenefits: BenefitItem[] = record.benefitsSummary.map(
      (benefitName) => ({
        name: benefitName,
        eligibility: '확인필요',
        summary: '해당 민원과 연계된 추천 공공 지원 혜택입니다.',
        requiredDocuments: ['신분증'],
        contactOrg: record.department,
      }),
    );

    setPrintPayload({
      document: reprintDoc,
      benefits: reprintBenefits,
      requiredDocuments: [],
      applicantInfo: EMPTY_APPLICANT_INFO,
      benefitSource: 'local',
    });

    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  // 시력 모드별 스타일 토큰
  const isLowVision = visionMode === 'lowVision';
  const isPresbyopia = visionMode === 'presbyopia';

  const quickCardGridClass = isLowVision
    ? 'grid-cols-1 gap-5'
    : isPresbyopia
      ? 'grid-cols-1 sm:grid-cols-2 gap-5'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4';

  const bodyTextMotionClass = isPresbyopia
    ? 'leading-relaxed tracking-wide font-medium'
    : isLowVision
      ? 'leading-relaxed tracking-wide font-semibold'
      : '';

  const summaryDocsLine = (() => {
    if (requiredDocuments.length === 0) return '별도 구비서류 없음';
    if (
      requiredDocuments.length === 1 &&
      requiredDocuments[0].requirement === '서류 불필요'
    ) {
      return '별도 구비서류 없음';
    }
    const coreNames = requiredDocuments.slice(0, 2).map((d) => d.name);
    const extraCount = requiredDocuments.length - coreNames.length;
    return extraCount > 0
      ? `${coreNames.join(', ')} 외 ${extraCount}건`
      : coreNames.join(', ');
  })();

  const summaryDocsWhereHint = (() => {
    const first = requiredDocuments[0];
    if (!first || first.requirement === '서류 불필요') return '';
    return first.whereToGet;
  })();

  const summaryBenefitsLine = (() => {
    if (recommendedBenefits.length === 0) {
      return '해당 없음 (신속 민원 처리)';
    }
    if (recommendedBenefits.length === 1) {
      return recommendedBenefits[0].name;
    }
    return `${recommendedBenefits[0].name} 등 ${recommendedBenefits.length}건`;
  })();

  const canForceSummarize =
    step === 'listening' &&
    !isAnalyzing &&
    conversation.some(
      (m) => m.role === 'user' && isSubstantiveUtterance(m.text),
    );

  const activeSubtitleText = isListening
    ? interimTranscript || '편하게 말씀해 주세요.'
    : isAnalyzing
      ? '말씀하신 내용을 정리하고 있습니다...'
      : micError || errorText || currentSubtitle;

  const activeSubtitleEyebrow = isListening
    ? '듣고 있습니다'
    : isAnalyzing
      ? '잠시만 기다려 주세요'
      : micError || errorText
        ? '안내'
        : activeQuickCard
          ? activeQuickCard.displayTitle
          : '민원 도우미';

  const step2QuickChoices =
    !isListening && !isAnalyzing
      ? activeQuickCard
        ? activeQuickCard.quickChoices
        : aiQuickReplies
      : [];

  return (
    <div
      className={`min-h-screen w-full overflow-x-clip flex flex-col relative select-none transition-colors duration-200 print:min-h-0 print:block print:bg-white print:text-black ${
        isLowVision
          ? 'bg-black text-white'
          : 'bg-[#F8FAFC] text-slate-900'
      } ${bodyTextMotionClass}`}
    >
      {/* 상단 최소 유틸리티 바 */}
      <header className="print:hidden sticky top-0 z-30 w-full box-border flex flex-wrap items-center justify-between gap-2 pl-6 pr-6 sm:pl-10 sm:pr-10 py-4">
        <button
          type="button"
          onClick={() => setDemoModalOpen(true)}
          className={`text-[14px] font-bold tracking-tight whitespace-nowrap transition-colors cursor-pointer ${
            isLowVision
              ? 'text-yellow-400 hover:text-yellow-300'
              : 'text-slate-400 hover:text-slate-600'
          }`}
          title="클릭하여 시연 메뉴 및 API 설정 열기"
        >
          민원 EASY
        </button>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <button
            type="button"
            onClick={() => setWelcomeGuideOpen(true)}
            className={`inline-flex items-center gap-[5px] rounded-xl px-[11px] sm:px-[13px] py-[7px] text-[13px] sm:text-[14px] leading-none font-extrabold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
              isLowVision
                ? 'bg-[#111111] border-2 border-yellow-400 text-[#FACC15] hover:bg-[#FACC15] hover:text-black'
                : 'bg-white border border-slate-200 text-slate-600 hover:border-[#1D4ED8] hover:text-[#1D4ED8] shadow-2xs'
            }`}
            aria-label="민원 EASY 지원 기능 이용 안내 다시 보기"
          >
            <HelpCircle className="w-[15px] h-[15px] shrink-0" />
            <span>이용 안내</span>
          </button>

          <div
            role="group"
            aria-label="시력 맞춤 화면 모드 선택"
            className={`inline-flex items-center rounded-xl p-[3px] shrink-0 ${
              isLowVision
                ? 'bg-[#111111] border-2 border-yellow-400'
                : 'bg-white border border-slate-200 shadow-2xs'
            }`}
          >
            {VISION_MODE_OPTIONS.map(({ mode, label }) => {
              const active = visionMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectVisionMode(mode)}
                  className={`rounded-lg px-[11px] sm:px-[14px] py-[6px] text-[13px] sm:text-[14px] leading-none font-extrabold whitespace-nowrap transition-all cursor-pointer ${
                    active
                      ? isLowVision
                        ? 'bg-[#FACC15] text-black'
                        : 'bg-[#1D4ED8] text-white shadow-2xs'
                      : isLowVision
                        ? 'text-white hover:text-yellow-300'
                        : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setDemoModalOpen(true)}
            className={`relative p-[8px] rounded-full shrink-0 transition-colors cursor-pointer ${
              isLowVision
                ? 'text-yellow-400/80 hover:text-yellow-300'
                : 'text-slate-300 hover:text-slate-500'
            }`}
            aria-label="시연 및 API 키 설정 열기"
            title="시연 및 API 키 설정"
          >
            <Settings className="w-[20px] h-[20px]" />
            {!hasApiKey && (
              <span
                className={`absolute top-[6px] right-[6px] w-[7px] h-[7px] rounded-full ${
                  isLowVision ? 'bg-[#FACC15]' : 'bg-[#1D4ED8]/60'
                }`}
                aria-hidden="true"
              />
            )}
          </button>
        </div>
      </header>

      {/* 메인 화면 영역 */}
      <main
        className={`print:hidden flex-1 flex flex-col items-center px-6 sm:px-10 pt-4 pb-16 ${
          step === 'overview' ? 'justify-start pt-6' : 'justify-center'
        }`}
      >
        {/* ================= 1단계: 대기 및 말하기 (idle) ================= */}
        {step === 'idle' && (
          <div className="w-full max-w-5xl flex flex-col items-center gap-12 sm:gap-16">
            <section
              aria-label="음성 민원 대기 화면"
              className="w-full max-w-3xl flex flex-col items-center text-center gap-10 sm:gap-12 pt-4 sm:pt-8"
            >
              <h1
                className={`text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight ${
                  isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
                }`}
              >
                어떤 도움이 필요하신가요?
              </h1>

              <div className="relative flex items-center justify-center">
                <span
                  className={`absolute rounded-full animate-mic-ripple pointer-events-none ${
                    isLowVision
                      ? 'w-52 h-52 sm:w-56 sm:h-56 bg-[#FACC15]/25'
                      : 'w-48 h-48 sm:w-56 sm:h-56 bg-[#1D4ED8]/15'
                  }`}
                  aria-hidden="true"
                />
                <button
                  type="button"
                  onClick={handleStartFromIdle}
                  className={`relative z-10 rounded-full active:scale-[0.98] flex flex-col items-center justify-center gap-3 transition-all cursor-pointer focus:outline-none ${
                    isLowVision
                      ? 'w-52 h-52 sm:w-56 sm:h-56 bg-[#FACC15] hover:bg-yellow-300 text-black border-4 border-white shadow-lg focus-visible:ring-4 focus-visible:ring-yellow-300'
                      : 'w-48 h-48 sm:w-56 sm:h-56 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-xl shadow-blue-900/15 focus-visible:ring-4 focus-visible:ring-blue-300'
                  }`}
                >
                  <Mic className="w-14 h-14 sm:w-16 sm:h-16" strokeWidth={2.2} />
                  <span className="text-lg sm:text-xl font-extrabold tracking-tight">
                    말씀해 주세요
                  </span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setStatusModalOpen(true)}
                className={`rounded-2xl transition-colors cursor-pointer ${
                  isLowVision
                    ? 'px-7 py-4 bg-[#111111] border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400 hover:text-black font-extrabold text-base'
                    : 'py-2 px-4 text-base font-medium text-slate-500 hover:text-[#1D4ED8]'
                }`}
              >
                민원 진행상태 조회
              </button>
            </section>

            {/* 하단: 마이크 없이 바로 접수 (자주 찾는 민원 6개 카드) */}
            <section
              aria-label="마이크 없이 바로 접수 자주 찾는 민원"
              className={`w-full pt-8 sm:pt-10 border-t ${
                isLowVision ? 'border-yellow-400/50' : 'border-slate-200/90'
              }`}
            >
              <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <h2
                  className={`text-xl sm:text-2xl font-extrabold ${
                    isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
                  }`}
                >
                  마이크 없이 바로 접수 (자주 찾는 민원)
                </h2>
                <p
                  className={`text-sm ${
                    isLowVision ? 'text-white' : 'text-slate-500'
                  }`}
                >
                  원하시는 민원을 누르면 음성 없이 바로 안내해 드립니다
                </p>
              </div>

              <div className={`grid ${quickCardGridClass}`}>
                {QUICK_ACCESS_COMPLAINTS.map((card) => (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleSelectQuickCard(card)}
                    className={`group text-left rounded-2xl transition-all cursor-pointer flex flex-col justify-between gap-4 focus:outline-none ${
                      isLowVision
                        ? 'bg-[#111111] border-2 border-yellow-400 hover:bg-yellow-400/15 p-7 min-h-[10.5rem] focus-visible:ring-4 focus-visible:ring-yellow-300'
                        : isPresbyopia
                          ? 'bg-white border-2 border-slate-200 hover:border-[#1D4ED8] p-6 shadow-2xs focus-visible:ring-4 focus-visible:ring-blue-200'
                          : 'bg-white border border-slate-200 hover:border-[#1D4ED8] hover:shadow-sm p-5 shadow-2xs focus-visible:ring-4 focus-visible:ring-blue-200'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`inline-block rounded-full px-3 py-0.5 text-xs font-extrabold ${
                            isLowVision
                              ? 'bg-[#FACC15] text-black'
                              : 'bg-blue-50 text-[#1D4ED8]'
                          }`}
                        >
                          {card.category}
                        </span>
                        <ChevronRight
                          className={`w-5 h-5 shrink-0 transition-transform group-hover:translate-x-1 ${
                            isLowVision
                              ? 'text-[#FACC15]'
                              : 'text-slate-400 group-hover:text-[#1D4ED8]'
                          }`}
                        />
                      </div>

                      <h3
                        className={`text-lg sm:text-xl font-extrabold leading-snug ${
                          isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
                        }`}
                      >
                        {card.displayTitle}
                      </h3>
                    </div>

                    <div
                      className={`pt-3 border-t text-xs sm:text-sm leading-relaxed ${
                        isLowVision
                          ? 'border-yellow-400/40 text-white'
                          : 'border-slate-100 text-slate-600'
                      }`}
                    >
                      <span
                        className={`font-bold mr-1.5 ${
                          isLowVision ? 'text-yellow-300' : 'text-slate-500'
                        }`}
                      >
                        필요 서류:
                      </span>
                      <span>{card.requiredDocsSummary}</span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* ================= 2단계: 자막형 AI 역질문 / 간편 선택 (listening) ================= */}
        {step === 'listening' && (
          <section
            aria-label="음성 및 간편 선택 안내 화면"
            className="w-full max-w-4xl flex-1 flex flex-col items-center justify-between py-4 sm:py-8 gap-8"
          >
            <div />

            <div className="w-full flex flex-col items-center text-center gap-6 px-2">
              <span
                className={`text-sm sm:text-base font-extrabold tracking-wide ${
                  isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                }`}
              >
                {activeSubtitleEyebrow}
              </span>

              <p
                className={`text-2xl sm:text-4xl font-extrabold leading-snug max-w-3xl ${
                  isLowVision ? 'text-white' : 'text-slate-900'
                }`}
                aria-live="polite"
              >
                {activeSubtitleText}
              </p>

              {isListening && (
                <div
                  className="flex items-center justify-center gap-2 h-8 mt-1"
                  aria-hidden="true"
                >
                  {[0, 0.15, 0.3, 0.45, 0.2, 0.35, 0.1].map((delay, idx) => (
                    <span
                      key={idx}
                      className={`w-2 h-7 rounded-full animate-sound-bar ${
                        isLowVision ? 'bg-[#FACC15]' : 'bg-[#1D4ED8]'
                      }`}
                      style={{ animationDelay: `${delay}s` }}
                    />
                  ))}
                </div>
              )}

              {isAnalyzing && (
                <Loader2
                  className={`w-9 h-9 animate-spin mt-1 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                />
              )}

              {step2QuickChoices.length > 0 && !needsApiKeyError && (
                <div className="w-full max-w-2xl flex flex-col gap-3 pt-2">
                  {step2QuickChoices.map((choice, idx) => (
                    <button
                      key={`${choice}-${idx}`}
                      type="button"
                      onClick={() => handleSelectQuickChoice(choice)}
                      className={`w-full text-left rounded-2xl transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isLowVision
                          ? 'bg-[#111111] border-2 border-yellow-400 hover:bg-[#FACC15] hover:text-black text-white px-6 py-5 text-base font-extrabold'
                          : 'bg-white border-2 border-slate-200 hover:border-[#1D4ED8] hover:bg-blue-50/50 text-slate-900 px-5 py-4 text-base sm:text-lg font-bold shadow-2xs'
                      }`}
                    >
                      <span>{choice}</span>
                      <ChevronRight
                        className={`w-5 h-5 shrink-0 ${
                          isLowVision ? 'text-current' : 'text-[#1D4ED8]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              )}

              {needsApiKeyError && (
                <button
                  type="button"
                  onClick={() => setDemoModalOpen(true)}
                  className={`mt-2 px-6 py-3.5 rounded-2xl text-base font-extrabold transition-colors cursor-pointer ${
                    isLowVision
                      ? 'bg-[#FACC15] text-black hover:bg-yellow-300'
                      : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                  }`}
                >
                  API 키 설정 열기
                </button>
              )}
            </div>

            <div className="w-full relative flex items-center justify-center pt-6">
              <button
                type="button"
                onClick={handleResetToIdle}
                className={`absolute left-0 bottom-4 inline-flex items-center gap-2 font-bold transition-colors cursor-pointer rounded-xl ${
                  isLowVision
                    ? 'px-4 py-3 bg-[#111111] border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400 hover:text-black text-sm'
                    : 'py-2 px-3 text-base text-slate-500 hover:text-slate-900'
                }`}
              >
                <RotateCcw className="w-5 h-5" />
                <span>처음으로</span>
              </button>

              <div className="relative flex items-center justify-center">
                {isListening && (
                  <>
                    <span
                      className={`absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full animate-mic-ripple pointer-events-none ${
                        isLowVision ? 'bg-[#FACC15]/30' : 'bg-[#1D4ED8]/25'
                      }`}
                    />
                    <span
                      className={`absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full animate-mic-ripple pointer-events-none ${
                        isLowVision ? 'bg-[#FACC15]/20' : 'bg-[#1D4ED8]/15'
                      }`}
                      style={{ animationDelay: '0.7s' }}
                    />
                  </>
                )}

                <button
                  type="button"
                  onClick={toggleListening}
                  disabled={isAnalyzing}
                  aria-label={isListening ? '음성 입력 마치기' : '대답하기'}
                  className={`relative z-10 w-32 h-32 sm:w-36 sm:h-36 rounded-full flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer focus:outline-none disabled:opacity-45 ${
                    isLowVision
                      ? 'bg-[#FACC15] hover:bg-yellow-300 text-black border-4 border-white shadow-lg'
                      : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-lg shadow-blue-900/15'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="w-10 h-10" />
                  ) : (
                    <Mic className="w-10 h-10" />
                  )}
                  <span className="text-sm sm:text-base font-extrabold">
                    {isListening ? '말씀 끝내기' : '대답하기'}
                  </span>
                </button>
              </div>
            </div>
          </section>
        )}

        {/* ================= 3단계: 핵심 요약 및 출력 (summary) ================= */}
        {step === 'summary' && draftDocument && (
          <section
            aria-label="민원 핵심 요약"
            className="w-full max-w-2xl flex flex-col items-center gap-8"
          >
            <h1
              className={`text-2xl sm:text-4xl font-extrabold text-center ${
                isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
              }`}
            >
              아래 내용으로 접수할까요?
            </h1>

            <div
              className={`w-full rounded-3xl p-7 sm:p-10 space-y-6 ${
                isLowVision
                  ? 'bg-[#111111] border-2 border-yellow-400'
                  : 'bg-white border border-slate-200 shadow-xs'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`block text-sm font-bold ${
                      isLowVision ? 'text-yellow-300' : 'text-slate-500'
                    }`}
                  >
                    담당 부서
                  </span>

                  <span
                    className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-extrabold whitespace-nowrap ${
                      benefitSource === 'gov24'
                        ? isLowVision
                          ? 'bg-[#FACC15] text-black border border-yellow-300'
                          : 'bg-blue-50 text-[#1D4ED8] border border-blue-200'
                        : isLowVision
                          ? 'bg-black text-yellow-200 border border-yellow-400'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {benefitSource === 'gov24'
                      ? '보조금24 실시간 조회'
                      : '기본 안내 데이터'}
                  </span>
                </div>
                <p
                  className={`text-2xl sm:text-3xl font-extrabold ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                >
                  {draftDocument.department}
                </p>
              </div>

              <div
                className={`border-t pt-6 space-y-1.5 ${
                  isLowVision ? 'border-yellow-400/40' : 'border-slate-100'
                }`}
              >
                <span
                  className={`block text-sm font-bold ${
                    isLowVision ? 'text-yellow-300' : 'text-slate-500'
                  }`}
                >
                  챙기실 서류
                </span>
                <p
                  className={`text-2xl sm:text-3xl font-extrabold leading-snug ${
                    isLowVision ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {summaryDocsLine}
                </p>
                {summaryDocsWhereHint && (
                  <p
                    className={`text-sm sm:text-base pt-1 leading-relaxed ${
                      isLowVision ? 'text-yellow-200' : 'text-slate-500'
                    }`}
                  >
                    {summaryDocsWhereHint}
                  </p>
                )}
              </div>

              <div
                className={`border-t pt-6 space-y-1.5 ${
                  isLowVision ? 'border-yellow-400/40' : 'border-slate-100'
                }`}
              >
                <span
                  className={`block text-sm font-bold ${
                    isLowVision ? 'text-yellow-300' : 'text-slate-500'
                  }`}
                >
                  받을 수 있는 혜택
                </span>
                <p
                  className={`text-2xl sm:text-3xl font-extrabold leading-snug ${
                    isLowVision ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {summaryBenefitsLine}
                </p>
              </div>
            </div>

            <div className="w-full flex flex-col items-center gap-4">
              <button
                type="button"
                onClick={handleOpenApplicantModal}
                className={`w-full rounded-2xl active:scale-[0.99] text-xl sm:text-2xl font-extrabold inline-flex items-center justify-center gap-3 transition-all cursor-pointer focus:outline-none ${
                  isLowVision
                    ? 'py-7 px-8 bg-[#FACC15] hover:bg-yellow-300 text-black border-4 border-white'
                    : 'py-6 px-8 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-lg shadow-blue-900/15'
                }`}
              >
                <Printer className="w-7 h-7 shrink-0" />
                <span>서류 출력 및 접수하기</span>
              </button>

              <button
                type="button"
                onClick={handleResetToIdle}
                className={`rounded-xl transition-colors cursor-pointer ${
                  isLowVision
                    ? 'px-6 py-3.5 bg-[#111111] border-2 border-yellow-400 text-[#FACC15] font-extrabold text-base'
                    : 'py-2 px-4 text-base font-medium text-slate-500 hover:text-slate-800'
                }`}
              >
                다시 말하기
              </button>
            </div>
          </section>
        )}

        {/* ================= 4단계: 완료 안내 (complete) ================= */}
        {step === 'complete' && (
          <section
            aria-label="접수 완료 안내"
            className="w-full max-w-2xl flex flex-col items-center text-center gap-8"
          >
            <div
              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center ${
                isLowVision
                  ? 'bg-[#111111] border-2 border-yellow-400'
                  : 'bg-blue-50'
              }`}
            >
              <CheckCircle2
                className={`w-16 h-16 sm:w-20 sm:h-20 ${
                  isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                }`}
                strokeWidth={2.2}
              />
            </div>

            <div className="space-y-4">
              <div
                className={`inline-flex flex-col items-center gap-1 rounded-2xl px-8 py-5 ${
                  isLowVision
                    ? 'bg-[#111111] border-2 border-yellow-400'
                    : 'bg-white border border-slate-200 shadow-2xs'
                }`}
              >
                <span
                  className={`text-sm font-bold ${
                    isLowVision ? 'text-yellow-300' : 'text-slate-500'
                  }`}
                >
                  접수번호
                </span>
                <span
                  className={`text-3xl sm:text-4xl font-extrabold tracking-wider font-mono ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                >
                  {completedReceiptNumber}
                </span>
              </div>

              <h1
                className={`text-2xl sm:text-4xl font-extrabold leading-snug pt-2 ${
                  isLowVision ? 'text-white' : 'text-slate-900'
                }`}
              >
                접수가 완료되었습니다.
                <br />
                아래에서 출력된 서류를 챙겨주세요.
              </h1>

              {completedHasLookupKey && (
                <p
                  className={`text-sm sm:text-base font-medium ${
                    isLowVision ? 'text-yellow-200' : 'text-slate-600'
                  }`}
                >
                  진행상태는 나중에 <strong>성명 + 생년월일 6자리 + 비밀번호 4자리</strong>로 한눈에 확인하실 수 있습니다.
                </p>
              )}
            </div>

            <div className="flex flex-col items-center gap-4 pt-2">
              <button
                type="button"
                onClick={handleResetToIdle}
                className={`rounded-2xl text-xl font-extrabold transition-colors cursor-pointer ${
                  isLowVision
                    ? 'px-10 py-6 bg-[#FACC15] hover:bg-yellow-300 text-black border-4 border-white'
                    : 'px-10 py-5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-md'
                }`}
              >
                처음으로 돌아가기
              </button>

              <p
                className={`text-base font-medium ${
                  isLowVision ? 'text-white' : 'text-slate-500'
                }`}
              >
                <span
                  className={`font-extrabold tabular-nums ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                >
                  {countdown}
                </span>
                초 후 처음 화면으로 자동 이동합니다
              </p>
            </div>
          </section>
        )}

        {/* ================= 내 민원 오버뷰 대시보드 (overview) ================= */}
        {step === 'overview' && (
          <MyComplaintsOverview
            records={overviewRecords}
            visionMode={visionMode}
            inactivitySecondsLeft={inactivitySecondsLeft}
            onExit={handleResetToIdle}
            onAdvanceStep={handleAdvanceOverviewStep}
            onReprint={handleReprintFromOverview}
          />
        )}
      </main>

      {/* 최초 진입 및 60초 자동 초기화 복귀 시 지원 기능 안내 모달 */}
      <WelcomeGuideModal
        isOpen={welcomeGuideOpen}
        onClose={handleCloseWelcomeGuide}
        visionMode={visionMode}
      />

      {/* 숨김 모달: API 키 + 보조금24 키 + 시연 예시 문장 + 텍스트 입력 */}
      <KioskDemoModal
        isOpen={demoModalOpen}
        onClose={() => setDemoModalOpen(false)}
        onApiKeySaved={refreshApiKeyState}
        onSendDemoText={(text) => {
          setActiveQuickCard(null);
          void handleUtterance(text);
        }}
        canForceSummarize={canForceSummarize}
        onForceSummarize={() => {
          setActiveQuickCard(null);
          void handleUtterance('', true);
        }}
        visionMode={visionMode}
      />

      {/* 조회 로그인 모달: 성명 + 생년월일 6자리 + 비밀번호 4자리 (SHA-256) */}
      <StatusModal
        isOpen={statusModalOpen}
        onClose={() => setStatusModalOpen(false)}
        onAuthenticated={handleOverviewAuthenticated}
        onSpeak={(text) => speak(text, true)}
        visionMode={visionMode}
      />

      {/* 출력 직전 신청인 인적사항 + 조회 비밀번호 입력 모달 */}
      <ApplicantInfoModal
        isOpen={applicantModalOpen}
        onClose={() => setApplicantModalOpen(false)}
        onConfirmPrint={(info) => {
          void executeSubmitAndPrint(info);
        }}
        onSkipHandwritePrint={() => {
          void executeSubmitAndPrint(EMPTY_APPLICANT_INFO);
        }}
        onSpeak={(text) => speak(text, true)}
        visionMode={visionMode}
      />

      {/* A4 인쇄/PDF 전용 공식 민원 신청서 */}
      <PrintableOfficialForm
        document={printPayload.document}
        benefits={printPayload.benefits}
        requiredDocuments={printPayload.requiredDocuments}
        applicantInfo={printPayload.applicantInfo}
        benefitSource={printPayload.benefitSource}
      />
    </div>
  );
}

export default App;
