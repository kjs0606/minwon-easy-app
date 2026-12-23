/** 서버에 API 키가 설정되어 있는지 여부 (키 값은 브라우저로 내려오지 않습니다) */
export const serverKeys = { gemini: false, gov24: false };

export async function loadServerKeys(): Promise<void> {
  try {
    const res = await fetch('/api/status', { signal: AbortSignal.timeout(3000) });
    if (res.ok) Object.assign(serverKeys, await res.json());
  } catch {
    // 서버 함수가 없는 환경에서는 직접 입력한 키만 사용합니다.
  }
}
