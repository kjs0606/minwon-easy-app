import { useEffect, useRef, useState } from 'react';
import {
  CameraOff,
  CheckCircle2,
  FlipHorizontal2,
  Loader2,
  PenLine,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  createIdCardOcrSession,
  type IdCardOcrSession,
  type ParsedIdCardResult,
} from '../utils/idCardOcr';
import type { VisionMode } from '../types/complaint';

interface IdCardScannerViewProps {
  visionMode: VisionMode;
  onDetected: (result: ParsedIdCardResult) => void;
  onCancel: () => void;
  onSpeak?: (text: string) => void;
  cancelLabel?: string;
}

type ScanStage =
  | 'connecting'
  | 'initializing'
  | 'scanning'
  | 'detected'
  | 'error';

const AUTO_SCAN_INTERVAL_MS = 1500;
const AUTO_COMPLETE_DELAY_MS = 800;

function formatCameraErrorMessage(err: unknown): string {
  const errName =
    err instanceof DOMException || err instanceof Error ? err.name : '';

  if (errName === 'NotReadableError' || errName === 'TrackStartError') {
    return '카메라가 다른 앱(화상회의·카메라 앱 등)에서 사용 중입니다. 다른 앱을 종료한 뒤 [카메라 다시 연결] 버튼을 눌러주세요.';
  }
  if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
    return '카메라 사용 권한이 거부되었습니다. 브라우저 주소창의 카메라 권한을 허용한 뒤 [카메라 다시 연결] 버튼을 눌러주세요.';
  }
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return '연결된 웹캠(카메라)을 찾을 수 없습니다. 카메라 연결 상태를 확인한 뒤 [카메라 다시 연결] 버튼을 눌러주세요.';
  }
  if (
    errName === 'OverconstrainedError' ||
    errName === 'ConstraintNotSatisfiedError'
  ) {
    return '카메라 설정을 불러오지 못했습니다. [카메라 다시 연결] 버튼을 눌러 다시 시도해 주세요.';
  }
  if (errName === 'SecurityError') {
    return '보안 연결(HTTPS 또는 localhost) 환경에서만 카메라를 사용할 수 있습니다.';
  }

  return '카메라 화면을 시작하지 못했습니다. [카메라 다시 연결] 버튼을 누르거나 아래에서 직접 입력해 주세요.';
}

function stopStreamTracks(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => {
    try {
      track.onended = null;
      track.stop();
    } catch {
      // ignore track stop error
    }
  });
}

export function IdCardScannerView({
  visionMode,
  onDetected,
  onCancel,
  onSpeak,
  cancelLabel = '직접 입력하기',
}: IdCardScannerViewProps) {
  const [scanStage, setScanStage] = useState<ScanStage>('connecting');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isMirrored, setIsMirrored] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const isMirroredRef = useRef<boolean>(false);

  const onDetectedRef = useRef(onDetected);
  const onSpeakRef = useRef(onSpeak);

  useEffect(() => {
    onDetectedRef.current = onDetected;
    onSpeakRef.current = onSpeak;
  }, [onDetected, onSpeak]);

  useEffect(() => {
    isMirroredRef.current = isMirrored;
  }, [isMirrored]);

  useEffect(() => {
    let isMounted = true;
    let localStream: MediaStream | null = null;
    let localOcrSession: IdCardOcrSession | null = null;
    let scanIntervalId: number | null = null;
    let completeTimerId: number | null = null;
    let cancelMetadataWait: (() => void) | null = null;
    let isScanningFrame = false;

    const cleanupResources = () => {
      isScanningFrame = false;

      if (cancelMetadataWait) {
        cancelMetadataWait();
        cancelMetadataWait = null;
      }

      if (scanIntervalId !== null) {
        window.clearInterval(scanIntervalId);
        scanIntervalId = null;
      }

      if (completeTimerId !== null) {
        window.clearTimeout(completeTimerId);
        completeTimerId = null;
      }

      stopStreamTracks(localStream);
      localStream = null;

      if (activeStreamRef.current) {
        stopStreamTracks(activeStreamRef.current);
        activeStreamRef.current = null;
      }

      const videoEl = videoRef.current;
      if (videoEl) {
        videoEl.onloadedmetadata = null;
        try {
          videoEl.pause();
        } catch {
          // ignore
        }
        videoEl.srcObject = null;
      }

      if (localOcrSession) {
        const toClose = localOcrSession;
        localOcrSession = null;
        void toClose.terminate();
      }
    };

    const startCameraAndScanner = async () => {
      setCameraError(null);
      setScanStage('connecting');

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        if (!isMounted) return;
        setCameraError(
          '현재 환경에서는 웹캠을 사용할 수 없습니다. 아래 [직접 입력하기] 버튼을 이용해 주세요.',
        );
        setScanStage('error');
        return;
      }

      // 1. PC/모바일 호환 카메라 제약 조건 + 즉시 { video: true } 폴백
      let acquiredStream: MediaStream;
      try {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false,
          });
        } catch (firstErr: unknown) {
          const firstErrName =
            firstErr instanceof DOMException ? firstErr.name : '';
          if (
            firstErrName === 'NotAllowedError' ||
            firstErrName === 'PermissionDeniedError'
          ) {
            throw firstErr;
          }
          acquiredStream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setCameraError(formatCameraErrorMessage(err));
        setScanStage('error');
        return;
      }

      // 2. 비동기 경쟁 상태(Race Condition) 방지: 이미 언마운트되었다면 즉시 트랙 종료
      if (!isMounted) {
        stopStreamTracks(acquiredStream);
        return;
      }

      localStream = acquiredStream;
      activeStreamRef.current = acquiredStream;

      // 카메라 연결 해제(장치 분리 등) 시 검은 화면 대신 에러 및 재시도 안내
      acquiredStream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          if (!isMounted) return;
          setCameraError(
            '카메라 연결이 끊어졌습니다. [카메라 다시 연결] 버튼을 눌러 다시 시도해 주세요.',
          );
          setScanStage('error');
        };
      });

      const videoEl = videoRef.current;
      if (!videoEl) {
        cleanupResources();
        return;
      }

      // 3. 비디오 강제 재생 보장: srcObject 할당 직후 onloadedmetadata에서 await video.play() 명시 호출
      try {
        await new Promise<void>((resolve, reject) => {
          let settled = false;

          const finish = () => {
            if (settled) return;
            settled = true;
            videoEl.onloadedmetadata = null;
            cancelMetadataWait = null;
            resolve();
          };

          const handleMetadataReady = async () => {
            if (settled) return;
            settled = true;
            videoEl.onloadedmetadata = null;
            cancelMetadataWait = null;

            if (!isMounted) {
              resolve();
              return;
            }

            try {
              await videoEl.play();
              resolve();
            } catch (playErr) {
              reject(playErr);
            }
          };

          cancelMetadataWait = finish;

          videoEl.onloadedmetadata = () => {
            void handleMetadataReady();
          };

          videoEl.srcObject = acquiredStream;

          if (videoEl.readyState >= HTMLMediaElement.HAVE_METADATA) {
            void handleMetadataReady();
          }
        });
      } catch (playErr: unknown) {
        if (!isMounted) return;
        cleanupResources();
        setCameraError(formatCameraErrorMessage(playErr));
        setScanStage('error');
        return;
      }

      if (!isMounted) {
        cleanupResources();
        return;
      }

      // 4. 비디오 정상 재생 확인 후 온디바이스 OCR 엔진 초기화 및 스캔 루프 시작
      setScanStage('initializing');
      try {
        const session = await createIdCardOcrSession();
        if (!isMounted) {
          await session.terminate();
          return;
        }

        localOcrSession = session;
        setScanStage('scanning');

        const runOneTick = async () => {
          if (!isMounted || isScanningFrame) return;
          const currentVideo = videoRef.current;
          if (
            !currentVideo ||
            !localOcrSession ||
            currentVideo.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
            !currentVideo.videoWidth ||
            !currentVideo.videoHeight
          ) {
            return;
          }

          isScanningFrame = true;
          try {
            const parsed = await localOcrSession.scanVideoFrame(currentVideo, {
              mirror: isMirroredRef.current,
            });

            if (!isMounted) return;

            if (parsed.hasValidMatch) {
              if (scanIntervalId !== null) {
                window.clearInterval(scanIntervalId);
                scanIntervalId = null;
              }
              setScanStage('detected');
              onSpeakRef.current?.('신분증 인식이 완료되었습니다');

              completeTimerId = window.setTimeout(() => {
                if (!isMounted) return;
                cleanupResources();
                onDetectedRef.current(parsed);
              }, AUTO_COMPLETE_DELAY_MS);
            }
          } catch {
            // 개별 프레임 오류 무시 후 다음 주기 재시도
          } finally {
            isScanningFrame = false;
          }
        };

        scanIntervalId = window.setInterval(() => {
          void runOneTick();
        }, AUTO_SCAN_INTERVAL_MS);

        void runOneTick();
      } catch {
        if (!isMounted) return;
        cleanupResources();
        setCameraError(
          '신분증 자동 인식 엔진을 시작할 수 없습니다. [카메라 다시 연결] 버튼을 누르거나 아래에서 직접 입력해 주세요.',
        );
        setScanStage('error');
      }
    };

    void startCameraAndScanner();

    return () => {
      isMounted = false;
      cleanupResources();
    };
  }, [retryCount]);

  const handleRetryCamera = () => {
    setCameraError(null);
    setScanStage('connecting');
    setRetryCount((prev) => prev + 1);
  };

  const handleCancelClick = () => {
    stopStreamTracks(activeStreamRef.current);
    activeStreamRef.current = null;
    if (videoRef.current) {
      videoRef.current.onloadedmetadata = null;
      videoRef.current.srcObject = null;
    }
    onCancel();
  };

  const isLowVision = visionMode === 'lowVision';
  const isDetected = scanStage === 'detected';
  const isError = scanStage === 'error' || Boolean(cameraError);

  return (
    <div className="p-6 space-y-5">
      <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-black border-2 border-slate-800">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover transition-transform duration-150 ${
            isMirrored ? 'scale-x-[-1]' : ''
          } ${isError ? 'opacity-0' : 'opacity-100'}`}
        />

        {isError ? (
          /* 카메라 오류 / 점유 / 권한 거부 시 중앙 에러 안내 + [카메라 다시 연결] 버튼 */
          <div
            role="alert"
            className={`absolute inset-0 z-30 flex flex-col items-center justify-center text-center p-6 gap-4 ${
              isLowVision ? 'bg-black' : 'bg-slate-950/95'
            }`}
          >
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center ${
                isLowVision
                  ? 'bg-[#111111] border-2 border-yellow-400 text-[#FACC15]'
                  : 'bg-red-500/15 border border-red-400/40 text-red-400'
              }`}
            >
              <CameraOff className="w-7 h-7" />
            </div>

            <div className="space-y-1.5 max-w-md">
              <p
                className={`text-base sm:text-lg font-extrabold ${
                  isLowVision ? 'text-[#FACC15]' : 'text-white'
                }`}
              >
                카메라를 연결할 수 없습니다
              </p>
              <p
                className={`text-xs sm:text-sm leading-relaxed ${
                  isLowVision ? 'text-yellow-100' : 'text-slate-300'
                }`}
              >
                {cameraError}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRetryCamera}
              className={`inline-flex items-center justify-center gap-2 rounded-2xl font-extrabold text-sm sm:text-base transition-colors cursor-pointer ${
                isLowVision
                  ? 'px-6 py-4 bg-[#FACC15] hover:bg-yellow-300 text-black border-2 border-white'
                  : 'px-6 py-3.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white shadow-md'
              }`}
            >
              <RefreshCw className="w-5 h-5 shrink-0" />
              <span>카메라 다시 연결</span>
            </button>
          </div>
        ) : (
          <>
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

            {/* 중앙 사각형 신분증 가이드 프레임 */}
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

                {(scanStage === 'connecting' ||
                  scanStage === 'initializing') && (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/40">
                    <div className="inline-flex items-center gap-2 rounded-xl bg-black/85 px-4 py-2 text-sm font-bold text-white">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {scanStage === 'connecting'
                          ? '카메라 연결 중...'
                          : '인식 엔진 준비 중...'}
                      </span>
                    </div>
                  </div>
                )}

                {isDetected && (
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="inline-flex items-center gap-2 rounded-2xl bg-green-600/95 px-5 py-2.5 text-base sm:text-lg font-extrabold text-white shadow-lg">
                      <CheckCircle2 className="w-6 h-6 shrink-0" />
                      <span>신분증 인식 완료!</span>
                    </div>
                  </div>
                )}
              </div>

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
                  : scanStage === 'connecting'
                    ? '카메라를 연결하고 있습니다. 잠시만 기다려 주세요...'
                    : '신분증을 네모 칸에 대고 2초간 멈춰주세요 (자동 인식 중...)'}
              </p>
            </div>
          </>
        )}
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

      <button
        type="button"
        onClick={handleCancelClick}
        className={`w-full rounded-2xl font-bold text-base sm:text-lg inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
          isLowVision
            ? 'py-5 px-6 bg-black border-2 border-yellow-400 text-[#FACC15] hover:bg-yellow-400/20'
            : 'py-4 px-6 bg-slate-100 hover:bg-slate-200 text-slate-700'
        }`}
      >
        <PenLine className="w-5 h-5 shrink-0" />
        <span>{cancelLabel}</span>
      </button>
    </div>
  );
}
