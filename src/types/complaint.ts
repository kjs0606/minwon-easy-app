export type ComplaintStatus =
  | '접수 완료'
  | '부서 배정'
  | '현장 확인/처리 중'
  | '처리 완료';

export const COMPLAINT_STATUS_STEPS: ComplaintStatus[] = [
  '접수 완료',
  '부서 배정',
  '현장 확인/처리 중',
  '처리 완료',
];

export type StatusStepNumber = 1 | 2 | 3 | 4;

/**
 * localStorage에 저장되는 최소 민원 요약 레코드
 * - 성명, 생년월일, 비밀번호, 주민등록번호, 연락처 원본은 절대 저장하지 않음
 * - userKey는 SHA-256(성명 + 생년월일6자리 + 비밀번호4자리) 단방향 해시 문자열
 */
export interface UserComplaintRecord {
  userKey: string;
  receiptId: string;
  category: string;
  title: string;
  department: string;
  createdAt: string;
  statusStep: StatusStepNumber;
  benefitsSummary: string[];
}

export type BenefitEligibility = '높음' | '보통' | '확인필요';

export type BenefitDataSource = 'gov24' | 'local';

export interface BenefitItem {
  name: string;
  eligibility: BenefitEligibility;
  summary: string;
  requiredDocuments: string[];
  contactOrg: string;
}

export type DocumentRequirementLevel =
  | '필수'
  | '선택'
  | '해당 시 필수'
  | '서류 불필요';

export type DocumentChannelType =
  | '온라인·방문'
  | '방문 발급'
  | '직접 지참'
  | '해당 기관 발급'
  | '별도 서류 없음';

export interface RequiredDocumentGuide {
  name: string;
  requirement: DocumentRequirementLevel;
  whereToGet: string;
  channelType: DocumentChannelType;
  onlinePortalName?: string;
  onlineUrl?: string;
  tip?: string;
}

export interface ComplaintDocument {
  receiptNumber: string;
  title: string;
  department: string;
  location: string;
  content: string;
  submittedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  quickReplies?: string[];
}

export interface GeminiAnalysisResult {
  status: 'need_more_info' | 'ready';
  assistantReply: string;
  suggestedQuickReplies: string[];
  searchKeywords: string[];
  benefitSource: BenefitDataSource;
  document: {
    title: string;
    department: string;
    location: string;
    content: string;
  };
  requiredDocuments: RequiredDocumentGuide[];
  benefits: BenefitItem[];
}

export type VisionMode = 'default' | 'presbyopia' | 'lowVision';

/**
 * 인쇄 및 조회용 단방향 해시 생성에만 일시적으로 사용하는 신청인 인적사항
 * (절대 Gemini API 전송 및 localStorage 원본 저장 금지, 인쇄 직후 즉시 초기화)
 */
export interface EphemeralApplicantInfo {
  name: string;
  rrnFront: string;
  rrnBack: string;
  phone: string;
  lookupPin: string;
}
