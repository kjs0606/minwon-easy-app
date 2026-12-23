import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FlipHorizontal2,
  Loader2,
  PenLine,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  createIdCardOcrSession,
  type IdCardOcrSession,
} from '../utils/idCardOcr';
import type { EphemeralApplicantInfo, VisionMode } from '../types/complaint';

interface ApplicantInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmPrint: (info: EphemeralApplicantInfo) => void;
  onSkipHandwritePrint: () => void;
  onSpeak?: (text: string) => void;
  visionMode: VisionMode;
}

type ModalMode = 'form' | 'camera';
type ScanStage = 'initializing' | 'scanning' | 'detected';

const AUTO_SCAN_INTERVAL_MS = 1500;
const AUTO_COMPLETE_DELAY_MS = 800;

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
  const [mode, setMode] = useState<ModalMode>('form');
  const [scanStage, setScanStage] = useState<ScanStage>('initializing');
  const [isMirrored, setIsMirrored] = useState(false);

  const [name, setName] = useState('');
  const [rrnFront, setRrnFront] = useState('');
  const [rrnBack, setRrnBack] = useState('');
  const [phone, setPhone] = useState('');

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [ocrNotice, setOcrNotice] = useState<{
    type: 'success' | 'partial';
    message: string;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ocrSessionRef = useRef<IdCardOcrSession | null>(null);
  const scanIntervalRef = useRef<number | null>(null);
  const completeTimerRef = useRef<number | null>(null);
  const isScanningRef = useRef<boolean>(false);
  const sessionTokenRef = useRef<number>(0);
  const isMirroredRef = useRef<boolean>(false);
  const onSpeakRef = useRef(onSpeak);

  useEffect(() => {
    onSpeakRef.current = onSpeak;
  }, [onSpeak]);

  useEffect(() => {
    isMirroredRef.current = isMirrored;
  }, [isMirrored]);

  const isLowVision = visionMode === 'lowVision';
  const isPresbyopia = visionMode === 'presbyopia';

  // 스캔 루프 + 완료 타이머 + 웹캠 스트림 + Tesseract 워커를 누수 없이 즉시 완전 정리
  const cleanupCameraAndOcr = useCallback(() => {
    sessionTokenRef.current += 1;
    isScanningRef.current = false;

    if (scanIntervalRef.current !== null) {
      window.clearInterval(scanIntervalRef.current);
      scanIntervalRef.current = null;
    }

    if (completeTimerRef.current !== null) {
      window.clearTimeout(completeTimerRef.current);
      completeTimerRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    if (ocrSessionRef.current) {
      const sessionToClose = ocrSessionRef.current;
      ocrSessionRef.current = null;
      void sessionToClose.terminate();
    }
  }, []);

  const clearAllState = useCallback(() => {
    cleanupCameraAndOcr();
    setMode('form');
    setScanStage('initializing');
    setIsMirrored(false);
    setName('');
    setRrnFront('');
    setRrnBack('');
    setPhone('');
    setCameraError(null);
    setOcrNotice(null);
  }, [cleanupCameraAndOcr]);

  useEffect(() => {
    if (!isOpen) {
      clearAllState();
    }
    return () => {
      cleanupCameraAndOcr();
    };
  }, [isOpen, clearAllState, cleanupCameraAndOcr]);

  // camera 모드 진입 시 video 스트림 연결 + 워커 1회 초기화 + 1.5초 핸즈프리 자동 스캔 루프 시작
  useEffect(() => {
    if (!isOpen || mode !== 'camera') return;

    const myToken = sessionTokenRef.current;
    const videoEl = videoRef.current;
    const stream = streamRef.current;

    if (videoEl && stream) {
      videoEl.srcObject = stream;
      void videoEl.play().catch(() => {
        // autoplay policy fallback
      });
    }

    let cancelled = false;
    setScanStage('initializing');

    const startHandsFreeLoop = async () => {
      try {
        // 모달이 열린 동안 워커를 최초 1회만 초기화하여 메모리에 유지
        const session = await createIdCardOcrSession();

        // 초기화 도중 사용자가 취소/닫기를 누른 경우 즉시 워커 종료
        if (cancelled || sessionTokenRef.current !== myToken) {
          await session.terminate();
          return;
        }

        ocrSessionRef.current = session;
        setScanStage('scanning');

        const runOneScanTick = async () => {
          // 이전 프레임 OCR이 진행 중이거나 세션이 종료되었으면 중복 실행 건너뜀
          if (
            cancelled ||
            sessionTokenRef.current !== myToken ||
            isScanningRef.current
          ) {
            return;
          }

          const currentVideo = videoRef.current;
          const activeSession = ocrSessionRef.current;
          if (
            !currentVideo ||
            !activeSession ||
            currentVideo.readyState < 2 ||
            !currentVideo.videoWidth
          ) {
            return;
          }

          isScanningRef.current = true;
          try {
            const parsed = await activeSession.scanVideoFrame(currentVideo, {
              mirror: isMirroredRef.current,
            });

            if (cancelled || sessionTokenRef.current !== myToken) {
              return;
            }

            if (parsed.hasValidMatch) {
              // 인식 성공 -> 즉시 스캔 루프 중단 + 초록 테두리 + TTS 안내
              if (scanIntervalRef.current !== null) {
                window.clearInterval(scanIntervalRef.current);
                scanIntervalRef.current = null;
              }
              setScanStage('detected');
              onSpeakRef.current?.('신분증 인식이 완료되었습니다');

              // 0.8초 뒤 웹캠·워커·캔버스 완전 종료 후 신청인 입력 폼으로 자동 이동
              completeTimerRef.current = window.setTimeout(() => {
                if (cancelled || sessionTokenRef.current !== myToken) return;

                cleanupCameraAndOcr();

                if (parsed.name) setName(parsed.name);
                if (parsed.rrnFront) setRrnFront(parsed.rrnFront);
                if (parsed.rrnBack) setRrnBack(parsed.rrnBack);

                const hasName = Boolean(parsed.name);
                const hasFullRrn = Boolean(parsed.rrnFront && parsed.rrnBack);

                if (hasName && hasFullRrn) {
                  setOcrNotice({
                    type: 'success',
                    message:
                      '신분증 인식이 완료되었습니다. 오타가 없는지 확인하시고 연락처가 필요하면 입력해 주세요.',
                  });
                } else {
                  setOcrNotice({
                    type: 'partial',
                    message: '인식되지 않은 항목만 직접 입력해 주세요.',
                  });
                }

                setMode('form');
              }, AUTO_COMPLETE_DELAY_MS);
            }
          } catch {
            // 개별 프레임 오류는 무시하고 다음 1.5초 주기에 재시도
          } finally {
            isScanningRef.current = false;
          }
        };

        // 1.5초 간격 실시간 자동 스캔 루프 시작
        scanIntervalRef.current = window.setInterval(() => {
          void runOneScanTick();
        }, AUTO_SCAN_INTERVAL_MS);

        // 첫 스캔도 지연 없이 1회 실행
        void runOneScanTick();
      } catch {
        if (cancelled || sessionTokenRef.current !== myToken) return;
        cleanupCameraAndOcr();
        setCameraError(
          '신분증 자동 인식 엔진을 시작할 수 없습니다. 아래 입력창에 직접 입력해 주세요.',
        );
        setMode('form');
      }
    };

    void startHandsFreeLoop();

    return () => {
      cancelled = true;
      if (scanIntervalRef.current !== null) {
        window.clearInterval(scanIntervalRef.current);
        scanIntervalRef.current = null;
      }
      if (completeTimerRef.current !== null) {
        window.clearTimeout(completeTimerRef.current);
        completeTimerRef.current = null;
      }
    };
  }, [isOpen, mode, cleanupCameraAndOcr]);

  if (!isOpen) return null;

  const handleOpenCamera = async () => {
    setCameraError(null);
    setOcrNotice(null);
    cleanupCameraAndOcr();

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        '현재 환경에서는 웹캠을 사용할 수 없습니다. 아래 입력창에 직접 입력해 주세요.',
      );
      setMode('form');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'environment',
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch (constraintErr: unknown) {
        const errName =
          constraintErr instanceof DOMException ? constraintErr.name : '';
        if (errName === 'NotAllowedError' || errName === 'SecurityError') {
          throw constraintErr;
        }
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      setScanStage('initializing');
      setMode('camera');
    } catch (err: unknown) {
      cleanupCameraAndOcr();
      const errName = err instanceof DOMException ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError(
          '카메라 사용 권한이 거부되었습니다. 브라우저 권한을 허용하시거나 아래 입력창에 직접 입력해 주세요.',
        );
      } else if (
        errName === 'NotFoundError' ||
        errName === 'DevicesNotFoundError'
      ) {
        setCameraError(
          '연결된 웹캠을 찾을 수 없습니다. 아래 입력창에 직접 입력해 주세요.',
        );
      } else {
        setCameraError(
          '카메라를 열 수 없습니다. 아래 입력창에 직접 입력해 주세요.',
        );
      }
      setMode('form');
    }
  };

  const handleManualInputFallback = () => {
    cleanupCameraAndOcr();
    setMode('form');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload: EphemeralApplicantInfo = {
      name: name.trim(),
      rrnFront: rrnFront.trim(),
      rrnBack: rrnBack.trim(),
      phone: phone.trim(),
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

  const isDetected = scanStage === 'detected';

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
              {mode === 'camera'
                ? '신분증 자동 인식'
                : '신청인 인적사항 입력'}
            </h2>
            <p
              className={`text-sm mt-0.5 ${
                isLowVision ? 'text-white' : 'text-slate-500'
              }`}
            >
              {mode === 'camera'
                ? '버튼을 누르지 않아도 네모 칸에 대고 있으면 자동으로 읽습니다.'
                : '출력할 민원 서류에 자동으로 채워 넣어 드립니다.'}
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

        {/* ================= 1. 핸즈프리 웹캠 자동 스캔 화면 ================= */}
        {mode === 'camera' && (
          <div className="p-6 space-y-5">
            <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-black border-2 border-slate-800">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transition-transform duration-150 ${
                  isMirrored ? 'scale-x-[-1]' : ''
                }`}
              />

              {/* 우측 상단 하드웨어 좌우 반전 대비 토글 버튼 */}
              <button
                type="button"
                aria-pressed={isMirrored}
                onClick={() => setIsMirrored((prev) => !prev)}
                className={`absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold shadow-md transition-colors cursor-pointer ${
                  isMirrored
                    ? isLowVision
                      ? 'bg-[#FACC15] text-black border-2 border-white'
                      : 'bg-[#1D4ED8] text-white border border-blue-400'
                    : isLowVision
                      ? 'bg-black/85 text-[#FACC15] border-2 border-yellow-400 hover:bg-yellow-400/20'
                      : 'bg-black/70 hover:bg-black/85 text-white border border-white/25'
                }`}
                title="웹캠 영상이 거울처럼 반전되어 보이면 눌러서 정방향으로 맞추세요"
              >
                <FlipHorizontal2 className="w-3.5 h-3.5 shrink-0" />
                <span>{isMirrored ? '좌우 반전 켜짐' : '좌우 반전'}</span>
              </button>

              {/* 어두운 바깥 마스킹 + 중앙 신분증 사각형 가이드 프레임 */}
              <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4">
                <div
                  className={`w-[84%] aspect-[1.586/1] rounded-2xl border-[4px] shadow-[0_0_0_9999px_rgba(0,0,0,0.48)] relative overflow-hidden transition-colors duration-300 ${
                    isDetected
                      ? 'border-green-500 bg-green-500/15'
                      : isLowVision
                        ? 'border-[#FACC15]'
                        : 'border-white'
                  }`}
                >
                  {/* 모서리 강조 브래킷 */}
                  <span
                    className={`absolute top-0 left-0 w-7 h-7 border-t-[5px] border-l-[5px] rounded-tl-xl transition-colors ${
                      isDetected
                        ? 'border-green-400'
                        : isLowVision
                          ? 'border-[#FACC15]'
                          : 'border-[#3B82F6]'
                    }`}
                  />
                  <span
                    className={`absolute top-0 right-0 w-7 h-7 border-t-[5px] border-r-[5px] rounded-tr-xl transition-colors ${
                      isDetected
                        ? 'border-green-400'
                        : isLowVision
                          ? 'border-[#FACC15]'
                          : 'border-[#3B82F6]'
                    }`}
                  />
                  <span
                    className={`absolute bottom-0 left-0 w-7 h-7 border-b-[5px] border-l-[5px] rounded-bl-xl transition-colors ${
                      isDetected
                        ? 'border-green-400'
                        : isLowVision
                          ? 'border-[#FACC15]'
                          : 'border-[#3B82F6]'
                    }`}
                  />
                  <span
                    className={`absolute bottom-0 right-0 w-7 h-7 border-b-[5px] border-r-[5px] rounded-br-xl transition-colors ${
                      isDetected
                        ? 'border-green-400'
                        : isLowVision
                          ? 'border-[#FACC15]'
                          : 'border-[#3B82F6]'
                    }`}
                  />

                  {/* 스캔 중 위아래로 움직이는 부드러운 스캔 라인 */}
                  {scanStage === 'scanning' && (
                    <div
                      className={`absolute left-2 right-2 h-1 rounded-full animate-id-scan-line ${
                        isLowVision
                          ? 'bg-[#FACC15] shadow-[0_0_14px_rgba(250,204,21,0.95)]'
                          : 'bg-[#3B82F6] shadow-[0_0_14px_rgba(59,130,246,0.95)]'
                      }`}
                      aria-hidden="true"
                    />
                  )}

                  {/* 초기화 중 배지 */}
                  {scanStage === 'initializing' && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                      <div className="inline-flex items-center gap-2 rounded-xl bg-black/80 px-4 py-2 text-sm font-bold text-white">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>인식 엔진 준비 중...</span>
                      </div>
                    </div>
                  )}

                  {/* 인식 성공 완료 오버레이 */}
                  {isDetected && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <div className="inline-flex items-center gap-2 rounded-2xl bg-green-600/95 px-5 py-2.5 text-base sm:text-lg font-extrabold text-white shadow-lg">
                        <CheckCircle2 className="w-6 h-6 shrink-0" />
                        <span>신분증 인식 완료!</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 하단 오버레이 안내 문구 */}
                <p
                  className={`mt-4 px-4 py-2 rounded-xl text-center text-sm sm:text-base font-extrabold shadow-md transition-colors ${
                    isDetected
                      ? 'bg-green-600 text-white'
                      : isLowVision
                        ? 'bg-black/90 text-[#FACC15] border border-yellow-400'
                        : 'bg-black/75 text-white'
                  }`}
                  aria-live="polite"
                >
                  {isDetected
                    ? '신분증 인식이 완료되었습니다'
                    : '신분증을 네모 칸에 대고 2초간 멈춰주세요 (자동 인식 중...)'}
                </p>
              </div>
            </div>

            <div
              className={`rounded-2xl px-4 py-3 flex items-center gap-2 text-xs sm:text-sm ${
                isLowVision
                  ? 'bg-black border border-yellow-400/70 text-yellow-200'
                  : 'bg-[#F8FAFC] border border-slate-200 text-slate-600'
              }`}
            >
              <ShieldCheck
                className={`w-4 h-4 shrink-0 ${
                  isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                }`}
              />
              <span>
                온디바이스 자동 인식 중이며, 이미지가 외부로 전송되지 않고 인식 즉시 파기됩니다.
              </span>
            </div>

            {/* 촬영 버튼 제거 — 직접 입력하기 버튼 1개만 깔끔하게 배치 */}
            <button
              type="button"
              onClick={handleManualInputFallback}
              className={`w-full rounded-2xl font-bold text-base sm:text-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                isLowVision
                  ? 'py-5 px-6 bg-black border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400/20'
                  : 'py-4 px-6 bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              <PenLine className="w-5 h-5 shrink-0" />
              <span>직접 입력하기</span>
            </button>
          </div>
        )}

        {/* ================= 2. 인적사항 입력 폼 화면 ================= */}
        {mode === 'form' && (
          <form onSubmit={handleSubmit} className="p-6 space-y-6">
            {/* 상단 웹캠 신분증 자동 스캔 버튼 */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => void handleOpenCamera()}
                className={`w-full rounded-2xl py-4 px-5 font-extrabold text-base sm:text-lg inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer ${
                  isLowVision
                    ? 'bg-black border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400/20'
                    : 'bg-blue-50 hover:bg-blue-100 text-[#1D4ED8] border-2 border-blue-200'
                }`}
              >
                <Camera className="w-6 h-6 shrink-0" />
                <span>신분증 스캔하기 (자동 인식)</span>
              </button>

              {/* 카메라 권한 거부 / 웹캠 없음 안내 */}
              {cameraError && (
                <div
                  role="alert"
                  className={`rounded-2xl px-4 py-3 flex items-start gap-2.5 text-sm font-bold leading-relaxed ${
                    isLowVision
                      ? 'bg-black border-2 border-yellow-400 text-[#FACC15]'
                      : 'bg-slate-100 border border-slate-300 text-slate-800'
                  }`}
                >
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{cameraError}</span>
                </div>
              )}

              {/* OCR 인식 완료 / 일부 미인식 안내 */}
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

            {/* 입력 폼 필드 */}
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
                  주민등록번호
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
                    placeholder="앞 6자리"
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

              {/* 연락처 (휴대폰 번호) */}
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
                신분증 사진과 인적사항은 외부 AI 서버로 절대 전송되지 않으며, A4 서류 출력 직후 기기 메모리에서 즉시 삭제됩니다.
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
