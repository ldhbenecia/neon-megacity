// 테스트가 generateLayout 한 번의 비싼 쿼리 호출 수에 상한을 둔다(공유 기기에서 시간 대신)
export const CALLS = { terrainHeight: 0, surfaceHeight: 0, zoneExact: 0 };

export function resetCalls(): void {
  CALLS.terrainHeight = 0;
  CALLS.surfaceHeight = 0;
  CALLS.zoneExact = 0;
}
