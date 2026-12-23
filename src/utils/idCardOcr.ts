import { createWorker, type Worker } from 'tesseract.js';

export interface ParsedIdCardResult {
  name: string;
  rrnFront: string;
  rrnBack: string;
  hasValidMatch: boolean;
}

export interface IdCardOcrSession {
  scanVideoFrame: (
    videoEl: HTMLVideoElement,
    options?: { mirror?: boolean },
  ) => Promise<ParsedIdCardResult>;
  terminate: () => Promise<void>;
}

const EXCLUDED_NAME_TOKENS = new Set([
  '주민등록증',
  '주민등록',
  '등록증',
  '운전면허증',
  '운전면허',
  '면허증',
  '자동차',
  '대한민국',
  '성명',
  '이름',
  '주소',
  '발급일자',
  '발급일',
  '적성검사',
  '갱신기간',
  '기간',
  '조건',
  '보통',
  '대형',
  '소형',
  '특수',
  '종보통',
  '구청장',
  '시장',
  '군수',
  '경찰청장',
  '청장',
  '특별시',
  '광역시',
  '자치시',
  '자치도',
  '경기도',
  '강원도',
  '충청도',
  '전라도',
  '경상도',
  '제주도',
  '서울',
  '부산',
  '대구',
  '인천',
  '광주',
  '대전',
  '울산',
  '세종',
  '재발급',
  '확인',
  '번호',
]);

// 한국 주요 성씨 목록 (배경 오인식 한글 잡음을 이름으로 잘못 감지하는 것을 방지)
const COMMON_KOREAN_SURNAMES = new Set(
  '김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구민류나진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용'.split(
    '',
  ),
);

function isLikelyAddressOrBoilerplate(token: string): boolean {
  if (EXCLUDED_NAME_TOKENS.has(token)) return true;
  if (
    /(?:시|군|구|동|읍|면|리|로|길|청|장|증|원|과|부|처|관)$/.test(token) &&
    token.length >= 3
  ) {
    return true;
  }
  return false;
}

function isPlausibleRrn(front: string, back: string): boolean {
  if (!/^\d{6}$/.test(front) || !/^\d{7}$/.test(back)) return false;
  const month = Number(front.slice(2, 4));
  const day = Number(front.slice(4, 6));
  const genderDigit = Number(back[0]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 && genderDigit >= 1 && genderDigit <= 8;
}

/**
 * tesseract.js OCR 텍스트에서 한국어 성명(2~4자) 및 주민등록번호(앞6-뒤7) 추출
 */
export function parseKoreanIdCardText(rawText: string): ParsedIdCardResult {
  const normalizedText = rawText.replace(/\r\n/g, '\n');
  const lines = normalizedText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  // 1. 주민등록번호 추출: 하이픈(-, —, –, _, ~)으로 구분된 앞 6자리 - 뒤 7자리
  let rrnFront = '';
  let rrnBack = '';
  let rrnLineIndex = -1;

  const rrnRegex = /(?:^|[^\d])(\d{6})\s*[-—–_~]\s*(\d{7})(?:[^\d]|$)/;
  const looseRrnRegex = /(\d[\d\s]{5,8})\s*[-—–_~]\s*(\d[\d\s]{6,10})/;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const strictMatch = line.match(rrnRegex);
    if (strictMatch && isPlausibleRrn(strictMatch[1], strictMatch[2])) {
      rrnFront = strictMatch[1];
      rrnBack = strictMatch[2];
      rrnLineIndex = i;
      break;
    }

    const looseMatch = line.match(looseRrnRegex);
    if (looseMatch) {
      const fDigits = looseMatch[1].replace(/\D/g, '');
      const bDigits = looseMatch[2].replace(/\D/g, '');
      if (fDigits.length >= 6 && bDigits.length >= 7) {
        const candF = fDigits.slice(-6);
        const candB = bDigits.slice(0, 7);
        if (isPlausibleRrn(candF, candB)) {
          rrnFront = candF;
          rrnBack = candB;
          rrnLineIndex = i;
          break;
        }
      }
    }
  }

  if (!rrnFront) {
    const wholeMatch = normalizedText.match(rrnRegex);
    if (wholeMatch && isPlausibleRrn(wholeMatch[1], wholeMatch[2])) {
      rrnFront = wholeMatch[1];
      rrnBack = wholeMatch[2];
    }
  }

  // 2. 성명 추출: 한글 2~4자 패턴 (우선순위 기반)
  let name = '';
  const hasIdCardContext =
    Boolean(rrnFront) ||
    /(?:주민등록|운전면허|등록증|면허증|발급|구청장|경찰청장)/.test(
      normalizedText,
    );

  // 우선순위 A: 주민등록증의 '홍길동(洪吉童)' 패턴
  const hanjaParenMatch = normalizedText.match(
    /([가-힣]{2,4})\s*[(\（][^)\）]{1,12}[)\）]/,
  );
  if (hanjaParenMatch && !isLikelyAddressOrBoilerplate(hanjaParenMatch[1])) {
    name = hanjaParenMatch[1];
  }

  // 우선순위 B: '성명' 또는 '이름' 라벨 뒤 패턴
  if (!name) {
    const labelMatch = normalizedText.match(
      /(?:성\s*명|이\s*름)\s*[:：]?\s*([가-힣]{2,4})/,
    );
    if (labelMatch && !isLikelyAddressOrBoilerplate(labelMatch[1])) {
      name = labelMatch[1];
    }
  }

  // 우선순위 C: 주민등록번호 바로 윗줄(1~2줄 위)에서 한글 2~4자 이름 탐색
  if (!name && rrnLineIndex > 0) {
    for (
      let idx = rrnLineIndex - 1;
      idx >= Math.max(0, rrnLineIndex - 2);
      idx -= 1
    ) {
      const candidates = lines[idx].match(/[가-힣]{2,4}/g) ?? [];
      const picked = candidates.find((c) => !isLikelyAddressOrBoilerplate(c));
      if (picked) {
        name = picked;
        break;
      }
    }
  }

  // 우선순위 D: 신분증 문맥이 확인된 경우 상단에서 일반 한국인 성씨 기반 2~4자 이름 탐색
  if (!name && hasIdCardContext) {
    for (const line of lines) {
      const candidates = line.match(/[가-힣]{2,4}/g) ?? [];
      const picked = candidates.find(
        (c) =>
          c.length >= 2 &&
          c.length <= 4 &&
          COMMON_KOREAN_SURNAMES.has(c[0]) &&
          !isLikelyAddressOrBoilerplate(c),
      );
      if (picked) {
        name = picked;
        break;
      }
    }
  }

  const hasValidMatch = Boolean((rrnFront && rrnBack) || name);
  return { name, rrnFront, rrnBack, hasValidMatch };
}

/**
 * 카메라 모달 1회 오픈당 Tesseract 워커를 딱 1번만 생성·재사용하는 온디바이스 OCR 세션.
 * 매 프레임 스캔 직후 캔버스를 즉시 파기하고, 종료 시 워커를 완전히 terminate합니다.
 */
export async function createIdCardOcrSession(): Promise<IdCardOcrSession> {
  const worker: Worker = await createWorker('kor+eng');
  const hiddenCanvas = document.createElement('canvas');
  let disposed = false;

  const wipeCanvas = () => {
    const ctx = hiddenCanvas.getContext('2d');
    if (ctx && hiddenCanvas.width > 0 && hiddenCanvas.height > 0) {
      ctx.clearRect(0, 0, hiddenCanvas.width, hiddenCanvas.height);
    }
    hiddenCanvas.width = 0;
    hiddenCanvas.height = 0;
  };

  return {
    async scanVideoFrame(
      videoEl: HTMLVideoElement,
      options?: { mirror?: boolean },
    ): Promise<ParsedIdCardResult> {
      if (disposed || !videoEl.videoWidth || !videoEl.videoHeight) {
        return { name: '', rrnFront: '', rrnBack: '', hasValidMatch: false };
      }

      // 중앙 신분증 가이드 프레임 영역만 잘라내기 (Crop)
      const videoW = videoEl.videoWidth;
      const videoH = videoEl.videoHeight;
      const cropW = Math.round(videoW * 0.84);
      const cropH = Math.round(videoH * 0.66);
      const cropX = Math.round((videoW - cropW) / 2);
      const cropY = Math.round((videoH - cropH) / 2);

      hiddenCanvas.width = cropW;
      hiddenCanvas.height = cropH;

      const ctx = hiddenCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        wipeCanvas();
        return { name: '', rrnFront: '', rrnBack: '', hasValidMatch: false };
      }

      try {
        ctx.save();
        if (options?.mirror) {
          // 사용자가 [좌우 반전] 토글을 켠 경우 캔버스도 동일하게 반전시켜 정방향 텍스트 인식
          ctx.translate(cropW, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(videoEl, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
        ctx.restore();

        // 그레이스케일 + 대비 보정으로 인식 속도 및 정확도 향상
        const imageData = ctx.getImageData(0, 0, cropW, cropH);
        const data = imageData.data;
        const contrast = 1.25;
        for (let i = 0; i < data.length; i += 4) {
          const gray =
            0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const enhanced = Math.min(
            255,
            Math.max(0, (gray - 128) * contrast + 128),
          );
          data[i] = enhanced;
          data[i + 1] = enhanced;
          data[i + 2] = enhanced;
        }
        ctx.putImageData(imageData, 0, 0);

        if (disposed) {
          return { name: '', rrnFront: '', rrnBack: '', hasValidMatch: false };
        }

        const {
          data: { text },
        } = await worker.recognize(hiddenCanvas);

        if (disposed) {
          return { name: '', rrnFront: '', rrnBack: '', hasValidMatch: false };
        }

        return parseKoreanIdCardText(text || '');
      } finally {
        // 매 프레임 인식 종료 즉시 캔버스 이미지 데이터 메모리 파기
        wipeCanvas();
      }
    },

    async terminate(): Promise<void> {
      if (disposed) return;
      disposed = true;
      wipeCanvas();
      try {
        await worker.terminate();
      } catch {
        // ignore termination error
      }
    },
  };
}
