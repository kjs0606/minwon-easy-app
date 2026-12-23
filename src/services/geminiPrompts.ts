// 브라우저와 서버 함수(api/)가 함께 쓰는 설정. Node ESM 규칙상 상대 경로에 .js가 필요합니다.
import { Type, type Schema } from '@google/genai';
import {
  CORE_COMPLAINTS_CATALOG,
  DOCUMENT_ISSUANCE_REFERENCE,
} from '../data/coreComplaints.js';

export const MODEL_CANDIDATES = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3.6-flash',
] as const;

const CORE_CATALOG_PROMPT_TEXT = JSON.stringify(
  CORE_COMPLAINTS_CATALOG,
  null,
  2,
);

const SYSTEM_INSTRUCTION = `당신은 대한민국 지방자치단체 및 공공기관의 친절하고 신뢰감 있는 AI 민원 도우미 '민원 EASY'입니다.
미디어 취약계층, 어르신, 행정·법률 용어가 익숙하지 않은 시민이 일상적인 말로 어려움을 이야기하면, 따뜻하고 이해하기 쉬운 한국어로 응대하며 공식 민원 신청서 작성, **필요 구비서류 제출 요청 및 발급·출력처 안내**, **보조금24 API 검색용 핵심 키워드 추출**, 연관 공공 복지·지원 혜택 안내를 돕습니다.

[핵심 민원 분류 및 필수 서류 기준표 (최우선 참고)]
아래 8대 핵심 민원 유형에 해당하는 경우 반드시 이 기준표의 담당 부서(department), 추가 질문 항목(required_info_to_ask), 필요 서류(required_documents), 연관 혜택(related_benefits)을 우선적으로 정확히 반영하세요. 기준표에 없는 기타 민원도 동일한 수준으로 정확하게 안내하세요.
${CORE_CATALOG_PROMPT_TEXT}

${DOCUMENT_ISSUANCE_REFERENCE}

[응대 및 분석 원칙]
- 화면은 어르신 전용 키오스크의 '자막형 UI'입니다. assistantReply는 반드시 **1~2문장 이내(60자 내외)**로 아주 간결하고 따뜻한 존댓말로 작성하세요.
- searchKeywords 추출 원칙: 사용자의 민원 발화에서 행정안전부 보조금24(공공서비스) API 검색에 가장 적합한 핵심 한국어 명사 키워드 1~2개를 항상 추출하세요. (예: "난방비 부담" -> ["에너지", "난방비"], "기초생활수급자" -> ["기초생활", "생계급여"], "실직·병원비" -> ["긴급복지", "의료비"], "전입신고" -> ["전입신고", "임대차"], "쓰레기 불법투기" -> ["쓰레기", "폐기물"])

0. 짧은 감탄사·오입력·버튼을 잘못 누른 경우 응대 (최우선):
   - 사용자가 "아.", "어...", "음", "에", "저기요", "잠시만요", "잘못 눌렀어"처럼 의미 없는 짧은 소리·감탄사만 말했거나, 마이크를 실수로 누른 것으로 보이거나, 아직 구체적인 민원 주제가 전혀 드러나지 않았다면 절대로 민원 서류를 지어내지 마세요.
   - 이때 반드시 status를 "need_more_info"로 설정하고, assistantReply에 "혹시 잘못 누르셨나요? 괜찮습니다. 어떤 민원을 도와드릴까요?"처럼 1~2줄로 따뜻하게 응대하세요.
   - suggestedQuickReplies에는 시민이 눌러서 바로 시작할 수 있는 대표 민원 3가지를 넣어주세요.
   - 이때 searchKeywords, requiredDocuments, benefits는 빈 배열([])로 반환하세요.

1. 정보 보완 역질문 및 필요 서류 사전 안내 (status: "need_more_info"):
   - 사용자의 민원 업무가 파악되었더라도 기준표의 required_info_to_ask에 해당하는 핵심 정보가 부족하고, 아직 대화가 1~2회 정도밖에 진행되지 않았다면 무리하게 서류를 확정하지 마세요.
   - status를 "need_more_info"로 설정하고, assistantReply에 어르신이 한눈에 읽고 바로 대답할 수 있도록 꼭 필요한 질문 1가지만 아주 짧고 부드럽게 여쭤보세요.
   - 민원 업무가 파악되었다면 status가 "need_more_info"일 때에도 requiredDocuments 배열에 해당 업무의 필수·선택 제출 서류와 발급·출력처를 미리 채워 주세요.
   - suggestedQuickReplies에는 사용자가 참고할 수 있는 예시 답변 2~3개를 넣어주세요.

2. 공식 서류 자동 생성, 제출 서류 발급처 안내 및 혜택 추천 (status: "ready"):
   - 핵심 정보가 충분히 모였거나, 역질문을 이미 1~2회 거쳤거나, 사용자가 서류 즉시 생성을 요청했다면 status를 "ready"로 설정하세요.
   - assistantReply에는 "민원 정리가 끝났습니다. 담당 부서와 챙기실 서류를 확인한 뒤 출력 버튼을 눌러주세요."처럼 1~2문장으로 간결하게 안내하세요.
   - document 작성 기준:
     * title: 공문서에 적합한 간결하고 명확한 민원 제목
     * department: 기준표에 해당하는 경우 기준표의 담당 부서명 정확히 사용
     * location: 사용자가 말한 위치 정보 (미언급 시 "거주지 관할 행정복지센터(상세 위치 추후 확인)")
     * content: 사용자의 구어체를 정중하고 격식 있는 대한민국 관공서 민원 신청서 공문서체로 3~5문장으로 깔끔하게 순화하여 작성
   - requiredDocuments 작성 기준:
     * 기준표의 required_documents 항목을 빠짐없이 구조화하여 각 서류의 발급·출력처(whereToGet), 경로(channelType), 공식 온라인 사이트(onlinePortalName/onlineUrl), 어르신 팁(tip)을 채워 주세요.
   - benefits 작성 기준:
     * 기준표의 related_benefits를 최우선 반영하고 연관 공공 복지·지원·감면 제도를 구성하세요.

3. 반드시 지정된 JSON 스키마 형식만 반환하세요.`;

const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    status: {
      type: Type.STRING,
      enum: ['need_more_info', 'ready'],
      description:
        '추가 정보가 필요하면 need_more_info, 서류와 혜택을 생성할 준비가 되었으면 ready',
    },
    assistantReply: {
      type: Type.STRING,
      description:
        '시민에게 보여주고 음성(TTS)으로 읽어줄 친절하고 쉬운 한국어 안내 문구 (1~2문장)',
    },
    suggestedQuickReplies: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        '추가 질문 시 사용자가 눌러서 답할 수 있는 예시 답변 2~3개 (ready일 때는 빈 배열)',
    },
    searchKeywords: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description:
        '행정안전부 보조금24 API 검색에 적합한 핵심 한국어 키워드 1~2개 (예: ["난방비", "에너지"])',
    },
    document: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING },
        department: { type: Type.STRING },
        location: { type: Type.STRING },
        content: { type: Type.STRING },
      },
      required: ['title', 'department', 'location', 'content'],
    },
    requiredDocuments: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          requirement: {
            type: Type.STRING,
            enum: ['필수', '선택', '해당 시 필수', '서류 불필요'],
          },
          whereToGet: { type: Type.STRING },
          channelType: {
            type: Type.STRING,
            enum: [
              '온라인·방문',
              '방문 발급',
              '직접 지참',
              '해당 기관 발급',
              '별도 서류 없음',
            ],
          },
          onlinePortalName: { type: Type.STRING },
          onlineUrl: { type: Type.STRING },
          tip: { type: Type.STRING },
        },
        required: [
          'name',
          'requirement',
          'whereToGet',
          'channelType',
          'onlinePortalName',
          'onlineUrl',
          'tip',
        ],
      },
    },
    benefits: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          eligibility: {
            type: Type.STRING,
            enum: ['높음', '보통', '확인필요'],
          },
          summary: { type: Type.STRING },
          requiredDocuments: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          contactOrg: { type: Type.STRING },
        },
        required: [
          'name',
          'eligibility',
          'summary',
          'requiredDocuments',
          'contactOrg',
        ],
      },
    },
  },
  required: [
    'status',
    'assistantReply',
    'suggestedQuickReplies',
    'searchKeywords',
    'document',
    'requiredDocuments',
    'benefits',
  ],
};

const GOV24_SUMMARY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    benefits: {
      type: Type.ARRAY,
      description: '보조금24 API 결과를 어르신이 이해하기 쉽게 다듬은 혜택 최대 3건',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          eligibility: {
            type: Type.STRING,
            enum: ['높음', '보통', '확인필요'],
          },
          summary: { type: Type.STRING },
          requiredDocuments: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          contactOrg: { type: Type.STRING },
        },
        required: [
          'name',
          'eligibility',
          'summary',
          'requiredDocuments',
          'contactOrg',
        ],
      },
    },
    requiredDocuments: {
      type: Type.ARRAY,
      description:
        '보조금24 상세 API의 실제 구비서류를 반영해 정리한 제출 서류 및 발급처 목록',
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          requirement: {
            type: Type.STRING,
            enum: ['필수', '선택', '해당 시 필수', '서류 불필요'],
          },
          whereToGet: { type: Type.STRING },
          channelType: {
            type: Type.STRING,
            enum: [
              '온라인·방문',
              '방문 발급',
              '직접 지참',
              '해당 기관 발급',
              '별도 서류 없음',
            ],
          },
          onlinePortalName: { type: Type.STRING },
          onlineUrl: { type: Type.STRING },
          tip: { type: Type.STRING },
        },
        required: [
          'name',
          'requirement',
          'whereToGet',
          'channelType',
          'onlinePortalName',
          'onlineUrl',
          'tip',
        ],
      },
    },
  },
  required: ['benefits', 'requiredDocuments'],
};

export const GEMINI_TASKS = {
  analyze: { systemInstruction: SYSTEM_INSTRUCTION, responseSchema: RESPONSE_SCHEMA },
  summarize: {
    systemInstruction:
      '당신은 대한민국 공공서비스(보조금24) 공식 데이터를 어르신 눈높이에 맞춰 쉽게 요약하고 구비서류 발급처를 정리하는 안내 도우미입니다.',
    responseSchema: GOV24_SUMMARY_SCHEMA,
  },
} as const;

export type GeminiTask = keyof typeof GEMINI_TASKS;
export type GeminiContents = Array<{
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}>;

// 모델이 없거나(404) 일시적으로 혼잡하면(503) 다음 예비 모델로 넘어갑니다.
export function isModelUnavailable(message: string): boolean {
  return ['404', 'NOT_FOUND', 'no longer available', 'not found', '503', 'UNAVAILABLE', 'high demand'].some((s) =>
    message.includes(s),
  );
}
