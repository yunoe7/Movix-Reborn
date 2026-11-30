import axios from 'axios';
import { MAIN_API } from '../config/runtime';
import type { MaintenanceSnapshot } from './sagaMaintenanceService.ts';

export interface SagaMaintenanceResponse {
  success: true;
  snapshot: MaintenanceSnapshot;
  generatedAt: string;
}

export interface SagaMaintenanceDecision {
  key: string;
  slug: string;
  status: 'review' | 'rejected' | 'confirmed';
  scope: 'suggestions' | 'missingWorks';
  note?: string;
}

/**
 * Lecture du rapport de maintenance via la Main API admin.
 * Le frontend n'a aucune autorité : l'endpoint applique `isAdmin` côté serveur.
 */
export async function fetchSagaMaintenanceSnapshot(): Promise<SagaMaintenanceResponse> {
  const token = localStorage.getItem('auth_token');
  const response = await axios.get<SagaMaintenanceResponse>(
    `${MAIN_API}/api/admin/sagas/maintenance`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      timeout: 20000,
    },
  );
  return response.data;
}

/**
 * Enregistre une décision humaine via la Main API. Le frontend n'a aucune
 * autorité : `isAdmin` est appliqué côté serveur avant toute écriture.
 */
export async function postSagaMaintenanceDecision(
  decision: SagaMaintenanceDecision,
): Promise<SagaMaintenanceResponse> {
  const token = localStorage.getItem('auth_token');
  const response = await axios.post<SagaMaintenanceResponse>(
    `${MAIN_API}/api/admin/sagas/maintenance/decision`,
    decision,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      timeout: 20000,
    },
  );
  return response.data;
}
