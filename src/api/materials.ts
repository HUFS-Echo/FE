import { ApiError, USE_MOCK, fail, fetchRequest, mockRequest } from './client';
import type { Material } from './types';
let materials: Material[] = [
  { materialId: 1, fileName: 'Português_A1_2026.pdf', pageCount: 120, usedScopeCount: 3, fileUrl: '/mock/materials/1.pdf', uploadedAt: '2026-11-17T09:00:00', lastUsedAt: '2026-11-23T10:00:00' },
  { materialId: 2, fileName: 'Caderno_gramática.pdf', pageCount: 84, usedScopeCount: 1, fileUrl: '/mock/materials/2.pdf', uploadedAt: '2026-11-17T09:00:00' },
  { materialId: 3, fileName: 'Diálogos_A1.pdf', pageCount: 56, usedScopeCount: 0, fileUrl: '/mock/materials/3.pdf', uploadedAt: '2026-11-17T09:00:00' },
];
/** A16 POST /prof/materials — Bearer(교수만), multipart/form-data mock */
function mockUploadMaterial(file: File) { return mockRequest('A16', () => { if (!file.name.toLowerCase().endsWith('.pdf')) fail(400, 'INVALID_FILE', 'PDF 파일만 올릴 수 있어요.'); const material = { materialId: Date.now(), fileName: file.name, pageCount: 56 }; materials = [material, ...materials]; return material; }, '강의자료를 올렸어요.'); }
/** A17 GET /prof/materials — Bearer(교수만) */
function mockGetMaterials() { return mockRequest<{ materials: Material[] }>('A17', () => ({ materials })); }
/** A18 DELETE /prof/materials/{materialId} — Bearer(교수만) */
function mockDeleteMaterial(materialId: number) { return mockRequest<null>('A18', () => { const target = materials.find((item) => item.materialId === materialId); if (target?.usedScopeCount) fail(409, 'MATERIAL_IN_USE', `학습 범위 ${target.usedScopeCount}개에서 사용 중인 자료예요.`); materials = materials.filter((item) => item.materialId !== materialId); return null; }, '강의자료를 삭제했어요.'); }
/** A16 POST /prof/materials — multipart/form-data(file) */
export function uploadMaterial(file: File) {
  if (USE_MOCK) return mockUploadMaterial(file);
  // 서버 한도는 20MB예요. 초과하면 서버가 413을 주는데 브라우저에서는 연결 오류처럼 보일 수 있어서 미리 안내합니다.
  if (file.size > 20 * 1024 * 1024) return Promise.reject(new ApiError(413, 'FILE_TOO_LARGE', '파일은 20MB까지 올릴 수 있어요.'));
  const body = new FormData();
  body.append('file', file);
  return fetchRequest<{ materialId: number; fileName: string; pageCount: number }>({ method: 'POST', path: '/prof/materials', body });
}
/** A17 GET /prof/materials */
export function getMaterials() { return USE_MOCK ? mockGetMaterials() : fetchRequest<{ materials: Material[] }>({ method: 'GET', path: '/prof/materials' }); }
/** A18 DELETE /prof/materials/{materialId} */
export function deleteMaterial(materialId: number) { return USE_MOCK ? mockDeleteMaterial(materialId) : fetchRequest<null>({ method: 'DELETE', path: `/prof/materials/${materialId}` }); }