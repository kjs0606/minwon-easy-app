import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

interface UseSpeechOptions {
  ttsEnabled: boolean;
  onFinalTranscript?: (text: string) => void;
}

export function useSpeech({ ttsEnabled, onFinalTranscript }: UseSpeechOptions) {
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [micError, setMicError] = useState<string | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalTranscriptRef = useRef(onFinalTranscript);
  const finalBufferRef = useRef('');

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const ttsSupported =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const stopSpeaking = useCallback(() => {
    if (!ttsSupported) return;
    window.speechSynthesis.cancel();
    setIsSpeaking(false);
  }, [ttsSupported]);

  const speak = useCallback(
    (text: string, force = false) => {
      if (!ttsSupported || (!ttsEnabled && !force)) return;
      const cleaned = text.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.lang = 'ko-KR';
      utterance.rate = 0.96;
      utterance.pitch = 1.0;

      const voices = window.speechSynthesis.getVoices();
      const koreanVoice =
        voices.find((v) => v.lang.toLowerCase().includes('ko-kr')) ??
        voices.find((v) => v.lang.toLowerCase().startsWith('ko'));
      if (koreanVoice) {
        utterance.voice = koreanVoice;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [ttsEnabled, ttsSupported],
  );

  useEffect(() => {
    if (!ttsEnabled) {
      stopSpeaking();
    }
  }, [ttsEnabled, stopSpeaking]);

  const stopListening = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore stop errors when already stopped
      }
    }
  }, []);

  const startListening = useCallback(() => {
    setMicError(null);

    if (!speechSupported) {
      setMicError(
        '현재 브라우저는 음성 인식을 지원하지 않습니다. Chrome 또는 Edge 브라우저를 이용하시거나 아래 입력창에 직접 입력해 주세요.',
      );
      return;
    }

    // Stop TTS so the microphone doesn't capture system speech
    stopSpeaking();

    const SpeechRecognitionCtor =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognitionCtor) return;

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'ko-KR';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    finalBufferRef.current = '';
    setInterimTranscript('');

    recognition.onstart = () => {
      setIsListening(true);
      setMicError(null);
    };

    recognition.onresult = (event: SpeechRecognitionEventLike) => {
      let interim = '';
      let finalChunk = '';

      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript ?? '';
        if (result.isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }

      if (finalChunk) {
        finalBufferRef.current = `${finalBufferRef.current} ${finalChunk}`.trim();
      }
      setInterimTranscript(`${finalBufferRef.current} ${interim}`.trim());
    };

    recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
      setIsListening(false);
      switch (event.error) {
        case 'not-allowed':
        case 'service-not-allowed':
          setMicError(
            '마이크 사용 권한이 거부되었습니다. 브라우저 주소창 왼쪽의 자물쇠(또는 마이크) 아이콘을 눌러 마이크 권한을 허용해 주시거나, 아래 텍스트 입력창으로 민원을 접수해 주세요.',
          );
          break;
        case 'no-speech':
          setMicError(
            '목소리가 들리지 않았습니다. 마이크 버튼을 다시 누르고 천천히 또렷하게 말씀해 주세요.',
          );
          break;
        case 'audio-capture':
          setMicError(
            '연결된 마이크를 찾을 수 없습니다. 마이크 연결 상태를 확인하거나 텍스트로 입력해 주세요.',
          );
          break;
        case 'network':
          setMicError(
            '음성 인식 서버와 연결이 원활하지 않습니다. 잠시 후 다시 시도하거나 텍스트로 입력해 주세요.',
          );
          break;
        case 'aborted':
          break;
        default:
          setMicError(
            '음성 인식 중 문제가 발생했습니다. 다시 시도하거나 아래 입력창에 직접 입력해 주세요.',
          );
          break;
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      const completedText = finalBufferRef.current.trim();
      finalBufferRef.current = '';
      setInterimTranscript('');
      if (completedText && onFinalTranscriptRef.current) {
        onFinalTranscriptRef.current(completedText);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setMicError('마이크를 시작할 수 없습니다. 잠시 후 다시 시도해 주세요.');
    }
  }, [speechSupported, stopSpeaking]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      if (ttsSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [ttsSupported]);

  return {
    isListening,
    interimTranscript,
    micError,
    clearMicError: () => setMicError(null),
    speechSupported,
    ttsSupported,
    isSpeaking,
    startListening,
    stopListening,
    toggleListening,
    speak,
    stopSpeaking,
  };
}
