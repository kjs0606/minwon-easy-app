import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileSearch,
  KeyRound,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  clearCustomApiKey,
  getApiKeySource,
  getStoredCustomApiKey,
  hasEnvApiKey,
  saveCustomApiKey,
} from '../services/geminiService';
import {
  clearGov24ApiKey,
  getGov24ApiKeySource,
  getStoredGov24ApiKey,
  hasEnvGov24ApiKey,
  saveGov24ApiKey,
} from '../services/gov24Service';
import { getLatestUserComplaintRecord, getStatusLabel } from '../utils/storage';

import type { UserComplaintRecord, VisionMode } from '../types/complaint';

const PRIMARY_DEMO_UTTERANCES = [
  {
    label: '쓰레기 신고',
    text: '우리 집 앞 길가에 쓰레기가 며칠째 방치되어 있어서 치워달라고 하고 싶어',
  },
  {
    label: '난방비 지원',
    text: '겨울이라 난방비가 너무 많이 나오는데 기초생활수급자도 지원받을 수 있는지 알고 싶어',
  },
  {
    label: '가로등 고장',
    text: '밤에 골목길 가로등이 꺼져서 너무 위험한데 고쳐달라고 어디에 말해야 해?',
  },
];

const EXTRA_DEMO_UTTERANCES = [
  {
    label: '전입신고·확정일자',
    text: '이사해서 전입신고랑 확정일자 받으려고 하는데 어떤 서류가 필요한가요?',
  },
  {
    label: '인감증명서 발급',
    text: '인감증명서 떼러 왔는데 필요한 서류가 뭔가요?',
  },
  {
    label: '등·초본 발급',
    text: '주민등록등본이랑 가족관계증명서를 어디서 뽑을 수 있나요?',
  },
  {
    label: '기초생활수급자',
    text: '생활이 어려워서 기초생활수급자 신청을 하려고 해요',
  },
  {
    label: '긴급복지지원',
    text: '갑자기 실직하고 병원비가 많이 나와서 긴급복지지원을 신청하고 싶어요',
  },
];

interface KioskDemoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApiKeySaved: () => void;
  onSendDemoText: (text: string) => void;
  canForceSummarize: boolean;
  onForceSummarize: () => void;
  visionMode: VisionMode;
}

export function KioskDemoModal({
  isOpen,
  onClose,
  onApiKeySaved,
  onSendDemoText,
  canForceSummarize,
  onForceSummarize,
  visionMode,
}: KioskDemoModalProps) {
  const isLowVision = visionMode === 'lowVision';
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [keyFeedback, setKeyFeedback] = useState<string | null>(null);
  const [gov24KeyInput, setGov24KeyInput] = useState('');
  const [showGov24Key, setShowGov24Key] = useState(false);
  const [gov24Feedback, setGov24Feedback] = useState<string | null>(null);
  const [manualText, setManualText] = useState('');
  const [showLatestReceipt, setShowLatestReceipt] = useState(false);
  const [latestRecord, setLatestRecord] =
    useState<UserComplaintRecord | null>(null);

  useEffect(() => {
    if (isOpen) {
      setApiKeyInput(getStoredCustomApiKey());
      setShowKey(false);
      setKeyFeedback(null);
      setGov24KeyInput(getStoredGov24ApiKey());
      setShowGov24Key(false);
      setGov24Feedback(null);
      setManualText('');
      setShowLatestReceipt(false);
      setLatestRecord(getLatestUserComplaintRecord());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const source = getApiKeySource();
  const envAvailable = hasEnvApiKey();
  const gov24Source = getGov24ApiKeySource();
  const gov24EnvAvailable = hasEnvGov24ApiKey();

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      setKeyFeedback('API 키를 입력해 주세요.');
      return;
    }
    saveCustomApiKey(trimmed);
    onApiKeySaved();
    setKeyFeedback('API 키가 저장되었습니다.');
  };

  const handleClearKey = () => {
    clearCustomApiKey();
    setApiKeyInput('');
    onApiKeySaved();
    setKeyFeedback(
      envAvailable
        ? '서버에 설정된 키로 전환했습니다.'
        : '저장된 API 키를 삭제했습니다.',
    );
  };

  const handleSaveGov24Key = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = gov24KeyInput.trim();
    if (!trimmed) {
      setGov24Feedback('보조금24 Decoding 키를 입력해 주세요.');
      return;
    }
    saveGov24ApiKey(trimmed);
    setGov24Feedback('보조금24 API 키가 저장되었습니다.');
  };

  const handleClearGov24Key = () => {
    clearGov24ApiKey();
    setGov24KeyInput('');
    setGov24Feedback(
      gov24EnvAvailable
        ? '서버에 설정된 키로 전환했습니다.'
        : '키를 삭제했습니다. (기본 안내 데이터로 자동 폴백)',
    );
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed) return;
    onClose();
    onSendDemoText(trimmed);
  };

  const handleSelectExample = (text: string) => {
    onClose();
    onSendDemoText(text);
  };

  return (
    <div
      className="print:hidden fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kiosk-demo-modal-title"
    >
      <div
        className={`w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl shadow-2xl ${
          isLowVision
            ? 'bg-[#111111] border-2 border-yellow-400 text-white'
            : 'bg-white border border-slate-200 text-slate-900'
        }`}
      >
        {/* 헤더 */}
        <div
          className={`sticky top-0 border-b px-6 py-4 flex items-center justify-between ${
            isLowVision
              ? 'bg-black border-yellow-400'
              : 'bg-white border-slate-100'
          }`}
        >
          <div>
            <h2
              id="kiosk-demo-modal-title"
              className={`text-lg font-extrabold ${
                isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
              }`}
            >
              시연 및 관리자 설정
            </h2>
            <p
              className={`text-xs ${
                isLowVision ? 'text-white' : 'text-slate-500'
              }`}
            >
              API 키 관리 · 예시 문장 시연 · 텍스트 직접 입력
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-full transition-colors cursor-pointer ${
              isLowVision
                ? 'text-[#FACC15] border border-yellow-400 hover:bg-[#FACC15] hover:text-black'
                : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
            }`}
            aria-label="설정 모달 닫기"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-7">
          {/* 1. 시연용 예시 문장 */}
          <section className="space-y-3">
            <div
              className={`flex items-center gap-1.5 text-sm font-extrabold ${
                isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
              }`}
            >
              <Sparkles
                className={`w-4 h-4 ${
                  isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                }`}
              />
              <span>시연용 예시 발화 (클릭 시 즉시 실행)</span>
            </div>

            <div className="space-y-2">
              {PRIMARY_DEMO_UTTERANCES.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleSelectExample(item.text)}
                  className={`w-full text-left rounded-2xl px-4 py-3 transition-colors cursor-pointer ${
                    isLowVision
                      ? 'bg-black border-2 border-yellow-400 hover:bg-yellow-400/20 text-white'
                      : 'border border-slate-200 hover:border-[#1D4ED8] bg-[#F8FAFC] hover:bg-blue-50/50 text-slate-800'
                  }`}
                >
                  <span
                    className={`inline-block text-xs font-extrabold mb-0.5 ${
                      isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                    }`}
                  >
                    {item.label}
                  </span>
                  <p className="text-sm leading-snug">“{item.text}”</p>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 pt-1">
              {EXTRA_DEMO_UTTERANCES.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleSelectExample(item.text)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    isLowVision
                      ? 'bg-black border border-yellow-400 text-[#FACC15] hover:bg-[#FACC15] hover:text-black'
                      : 'bg-white border border-slate-200 text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </section>

          {/* 2. 텍스트 직접 입력 (마이크 불가 환경 / 시연용) */}
          <section
            className={`space-y-2.5 pt-5 border-t ${
              isLowVision ? 'border-yellow-400/40' : 'border-slate-100'
            }`}
          >
            <label
              htmlFor="hidden-manual-text-input"
              className={`block text-sm font-extrabold ${
                isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
              }`}
            >
              텍스트로 직접 말하기 (마이크 미사용 시)
            </label>
            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <input
                id="hidden-manual-text-input"
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="민원 내용이나 역질문 답변을 입력하세요..."
                className={`flex-1 rounded-xl px-3.5 py-2.5 text-sm outline-none ${
                  isLowVision
                    ? 'bg-black border-2 border-yellow-400 text-white placeholder:text-slate-300'
                    : 'border border-slate-300 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 text-slate-900'
                }`}
              />
              <button
                type="submit"
                disabled={!manualText.trim()}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-45 ${
                  isLowVision
                    ? 'bg-[#FACC15] hover:bg-yellow-300 text-black'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                }`}
              >
                <Send className="w-4 h-4" />
                전송
              </button>
            </form>

            {canForceSummarize && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onForceSummarize();
                }}
                className={`text-xs font-bold hover:underline cursor-pointer ${
                  isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                }`}
              >
                현재 대화 내용으로 바로 요약 화면(3단계)으로 넘어가기 →
              </button>
            )}
          </section>

          {/* 3. Gemini API 키 설정 */}
          <section
            className={`space-y-3 pt-5 border-t ${
              isLowVision ? 'border-yellow-400/40' : 'border-slate-100'
            }`}
          >
            <div className="flex items-center justify-between">
              <div
                className={`flex items-center gap-1.5 text-sm font-extrabold ${
                  isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
                }`}
              >
                <KeyRound
                  className={`w-4 h-4 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                />
                <span>Google Gemini API 키 설정</span>
              </div>
              <span
                className={`text-xs font-semibold ${
                  isLowVision ? 'text-yellow-200' : 'text-slate-500'
                }`}
              >
                {source === 'custom' && '직접 입력 키 사용 중'}
                {source === 'env' && '환경변수 키 사용 중'}
                {source === 'none' && '미설정'}
              </span>
            </div>

            <form onSubmit={handleSaveKey} className="space-y-3">
              <div className="relative">
                <input
                  type={showKey ? 'text' : 'password'}
                  value={apiKeyInput}
                  onChange={(e) => {
                    setApiKeyInput(e.target.value);
                    setKeyFeedback(null);
                  }}
                  placeholder="AIzaSy..."
                  autoComplete="off"
                  className={`w-full rounded-xl px-3.5 py-2.5 pr-11 text-sm outline-none ${
                    isLowVision
                      ? 'bg-black border-2 border-yellow-400 text-white placeholder:text-slate-300'
                      : 'border border-slate-300 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 text-slate-900'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowKey((prev) => !prev)}
                  className={`absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer ${
                    isLowVision
                      ? 'text-[#FACC15] hover:text-yellow-300'
                      : 'text-slate-400 hover:text-slate-700'
                  }`}
                  aria-label={showKey ? '키 숨기기' : '키 보기'}
                >
                  {showKey ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              {keyFeedback && (
                <div
                  className={`flex items-center gap-1.5 text-xs font-bold ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{keyFeedback}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                {source === 'custom' ? (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className={`inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                      isLowVision
                        ? 'text-yellow-200 hover:text-[#FACC15]'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    입력 키 삭제
                  </button>
                ) : (
                  <span
                    className={`text-[11px] ${
                      isLowVision ? 'text-yellow-200/80' : 'text-slate-400'
                    }`}
                  >
                    모델: gemini-3.5-flash-lite (자동 폴백)
                  </span>
                )}

                <button
                  type="submit"
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                    isLowVision
                      ? 'bg-[#FACC15] hover:bg-yellow-300 text-black'
                      : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                  }`}
                >
                  API 키 저장
                </button>
              </div>
            </form>
          </section>

          {/* 3-2. 행정안전부 보조금24 Open API 키 설정 (Decoding 키) */}
          <section
            className={`space-y-3 pt-5 border-t ${
              isLowVision ? 'border-yellow-400/40' : 'border-slate-100'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className={`flex items-center gap-1.5 text-sm font-extrabold ${
                  isLowVision ? 'text-[#FACC15]' : 'text-slate-900'
                }`}
              >
                <Database
                  className={`w-4 h-4 ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                />
                <span>보조금24 API 키 (Decoding 키)</span>
              </div>
              <span
                className={`text-xs font-semibold ${
                  isLowVision ? 'text-yellow-200' : 'text-slate-500'
                }`}
              >
                {gov24Source === 'custom' && '직접 입력 키 사용 중'}
                {gov24Source === 'env' && '환경변수 키 사용 중'}
                {gov24Source === 'none' && '미설정 (기본 데이터 폴백)'}
              </span>
            </div>

            <form onSubmit={handleSaveGov24Key} className="space-y-3">
              <div className="relative">
                <input
                  type={showGov24Key ? 'text' : 'password'}
                  value={gov24KeyInput}
                  onChange={(e) => {
                    setGov24KeyInput(e.target.value);
                    setGov24Feedback(null);
                  }}
                  placeholder="공공데이터포털 보조금24 일반 인증키 (Decoding)"
                  autoComplete="off"
                  className={`w-full rounded-xl px-3.5 py-2.5 pr-11 text-sm outline-none ${
                    isLowVision
                      ? 'bg-black border-2 border-yellow-400 text-white placeholder:text-slate-300'
                      : 'border border-slate-300 focus:border-[#1D4ED8] focus:ring-2 focus:ring-blue-100 text-slate-900'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => setShowGov24Key((prev) => !prev)}
                  className={`absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer ${
                    isLowVision
                      ? 'text-[#FACC15] hover:text-yellow-300'
                      : 'text-slate-400 hover:text-slate-700'
                  }`}
                  aria-label={showGov24Key ? '보조금24 키 숨기기' : '보조금24 키 보기'}
                >
                  {showGov24Key ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>

              {gov24Feedback && (
                <div
                  className={`flex items-center gap-1.5 text-xs font-bold ${
                    isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{gov24Feedback}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                {gov24Source === 'custom' ? (
                  <button
                    type="button"
                    onClick={handleClearGov24Key}
                    className={`inline-flex items-center gap-1 text-xs font-semibold cursor-pointer ${
                      isLowVision
                        ? 'text-yellow-200 hover:text-[#FACC15]'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    입력 키 삭제
                  </button>
                ) : (
                  <span
                    className={`text-[11px] ${
                      isLowVision ? 'text-yellow-200/80' : 'text-slate-400'
                    }`}
                  >
                    미입력·4초 타임아웃 시 기본 데이터로 자동 전환
                  </span>
                )}

                <button
                  type="submit"
                  className={`px-4 py-2 rounded-xl text-xs font-extrabold transition-colors cursor-pointer ${
                    isLowVision
                      ? 'bg-[#FACC15] hover:bg-yellow-300 text-black'
                      : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white'
                  }`}
                >
                  보조금24 키 저장
                </button>
              </div>
            </form>
          </section>

          {/* 4. 시연용: 최근 발급된 접수번호 보기 (메인 화면 비노출, 숨김 설정 전용) */}
          <section
            className={`pt-4 border-t ${
              isLowVision ? 'border-yellow-400/40' : 'border-slate-100'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                setLatestRecord(getLatestUserComplaintRecord());
                setShowLatestReceipt((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                isLowVision
                  ? 'text-yellow-300 hover:text-[#FACC15]'
                  : 'text-slate-500 hover:text-[#1D4ED8]'
              }`}
            >
              <FileSearch className="w-3.5 h-3.5" />
              <span>
                {showLatestReceipt
                  ? '시연용: 최근 접수 요약 숨기기'
                  : '시연용: 최근 접수 요약 보기'}
              </span>
            </button>

            {showLatestReceipt && (
              <div
                className={`mt-2.5 rounded-xl px-3.5 py-3 text-xs space-y-1 ${
                  isLowVision
                    ? 'bg-black border border-yellow-400 text-white'
                    : 'bg-[#F8FAFC] border border-slate-200 text-slate-700'
                }`}
              >
                {latestRecord ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span>
                        접수번호:{' '}
                        <strong
                          className={`font-mono ${
                            isLowVision ? 'text-[#FACC15]' : 'text-[#1D4ED8]'
                          }`}
                        >
                          {latestRecord.receiptId}
                        </strong>
                      </span>
                      <span
                        className={`font-mono text-[11px] ${
                          isLowVision ? 'text-yellow-200' : 'text-slate-500'
                        }`}
                      >
                        해시 키: {latestRecord.userKey.slice(0, 10)}…
                      </span>
                    </div>
                    <p
                      className={
                        isLowVision ? 'text-yellow-200' : 'text-slate-600'
                      }
                    >
                      {latestRecord.title} ({latestRecord.department} ·{' '}
                      {getStatusLabel(latestRecord.statusStep)})
                    </p>
                    <p
                      className={`text-[11px] ${
                        isLowVision ? 'text-yellow-200/80' : 'text-slate-400'
                      }`}
                    >
                      ※ 성명·생년월일·비밀번호 원본은 저장되지 않으며 SHA-256 해시로만 보관됩니다.
                    </p>
                  </>
                ) : (
                  <p
                    className={
                      isLowVision ? 'text-yellow-200' : 'text-slate-500'
                    }
                  >
                    최근 접수된 민원 기록이 없습니다.
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
