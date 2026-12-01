import { ApiError, fail, fetchFile, fetchRequest, mockRequest, isMockActive } from './client';
import type { Material } from './types';
let materials: Material[] = [
  { materialId: 1, fileName: 'Português_A1_2026.pdf', pageCount: 120, usedScopeCount: 3, fileUrl: '/mock/materials/1.pdf', uploadedAt: '2026-11-17T09:00:00', lastUsedAt: '2026-11-23T10:00:00' },
  { materialId: 2, fileName: 'Caderno_gramática.pdf', pageCount: 84, usedScopeCount: 1, fileUrl: '/mock/materials/2.pdf', uploadedAt: '2026-11-17T09:00:00' },
  { materialId: 3, fileName: 'Diálogos_A1.pdf', pageCount: 56, usedScopeCount: 0, fileUrl: '/mock/materials/3.pdf', uploadedAt: '2026-11-17T09:00:00' },
];
/** A16 POST /prof/materials — Bearer(교수만), multipart/form-data mock */
function mockUploadMaterial(file: File) { return mockRequest('A16', async () => { if (!file.name.toLowerCase().endsWith('.pdf')) fail(400, 'INVALID_FILE', 'PDF 파일만 올릴 수 있어요.'); const material = { materialId: Date.now(), fileName: file.name, pageCount: await countPdfPages(file) }; materials = [material, ...materials]; return material; }, '강의자료를 올렸어요.'); }
/** 데모 모드에서도 올린 PDF의 실제 쪽수를 씁니다(쪽 범위 검사가 맞아야 해서요). 못 읽으면 0으로 두고 범위 검사를 건너뜁니다. */
async function countPdfPages(file: File): Promise<number> {
  try { const { PDFDocument } = await import('pdf-lib'); return (await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true })).getPageCount(); }
  catch { return 0; }
}
/** A17 GET /prof/materials — Bearer(교수만) */
function mockGetMaterials() { return mockRequest<{ materials: Material[] }>('A17', () => ({ materials })); }
/** A18 DELETE /prof/materials/{materialId} — Bearer(교수만) */
function mockDeleteMaterial(materialId: number) { return mockRequest<null>('A18', () => { const target = materials.find((item) => item.materialId === materialId); if (target?.usedScopeCount) fail(409, 'MATERIAL_IN_USE', `학습 범위 ${target.usedScopeCount}개에서 사용 중인 자료예요.`); materials = materials.filter((item) => item.materialId !== materialId); return null; }, '강의자료를 삭제했어요.'); }
/** A16 POST /prof/materials — multipart/form-data(file) */
export function uploadMaterial(file: File) {
  if (isMockActive()) return mockUploadMaterial(file);
  // 서버 한도는 20MB예요. 초과하면 서버가 413을 주는데 브라우저에서는 연결 오류처럼 보일 수 있어서 미리 안내합니다.
  if (file.size > 20 * 1024 * 1024) return Promise.reject(new ApiError(413, 'FILE_TOO_LARGE', '파일은 20MB까지 올릴 수 있어요.'));
  const body = new FormData();
  body.append('file', file);
  return fetchRequest<{ materialId: number; fileName: string; pageCount: number }>({ method: 'POST', path: '/prof/materials', body });
}
/** A17 GET /prof/materials */
export function getMaterials() { return isMockActive() ? mockGetMaterials() : fetchRequest<{ materials: Material[] }>({ method: 'GET', path: '/prof/materials' }); }
/** A18 DELETE /prof/materials/{materialId} */
export function deleteMaterial(materialId: number) { return isMockActive() ? mockDeleteMaterial(materialId) : fetchRequest<null>({ method: 'DELETE', path: `/prof/materials/${materialId}` }); }

/**
 * GET /prof/materials/{materialId}/file — PDF 보기. Bearer가 필요해서 `<iframe src>`로 바로 열 수 없어요.
 * fetch로 받아 Blob URL로 바꿔 돌려줍니다(쓴 뒤 URL.revokeObjectURL로 정리). 파일이 없는 자료(시드 등)는 404예요.
 */
export async function getMaterialFileUrl(materialId: number): Promise<string> {
  if (isMockActive()) throw new ApiError(0, 'MOCK_NO_FILE', '데모 모드에서는 PDF를 볼 수 없어요.');
  try {
    const { blob } = await fetchFile({ method: 'GET', path: `/prof/materials/${materialId}/file` });
    return URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }));
  } catch (error) {
    if (error instanceof ApiError && error.code === 404) throw new ApiError(404, 'MATERIAL_FILE_MISSING', '이 강의자료는 서버에 PDF 파일이 없어요. PDF를 새로 올려 주세요.');
    throw error;
  }
}