import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import {
  CandidateTable,
  CreateParentInput,
  HealthStatus,
  MaintenanceInput,
  OverviewSummary,
  PartConfigDetailResponse,
  PartConfigRow,
  PartitionChildRow,
  PartitionDataInput,
  UndoPartitionInput,
  UpdateConfigInput,
} from './partman.types';

@Injectable({ providedIn: 'root' })
export class PartmanApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = '/api';

  getHealth(): Observable<HealthStatus> {
    return this.http.get<HealthStatus>(`${this.baseUrl}/health`);
  }

  getOverview(): Observable<OverviewSummary> {
    return this.http.get<OverviewSummary>(`${this.baseUrl}/partman/overview`);
  }

  getCandidateTables(): Observable<CandidateTable[]> {
    return this.http.get<CandidateTable[]>(`${this.baseUrl}/partman/tables/candidates`);
  }

  getConfigs(): Observable<PartConfigRow[]> {
    return this.http.get<PartConfigRow[]>(`${this.baseUrl}/partman/configs`);
  }

  getConfig(parentTable: string): Observable<PartConfigDetailResponse> {
    return this.http.get<PartConfigDetailResponse>(
      `${this.baseUrl}/partman/configs/${encodeURIComponent(parentTable)}`
    );
  }

  createParent(input: CreateParentInput): Observable<{ created: boolean; parentTable: string }> {
    return this.http.post<{ created: boolean; parentTable: string }>(
      `${this.baseUrl}/partman/configs`,
      input
    );
  }

  updateConfig(parentTable: string, input: UpdateConfigInput): Observable<PartConfigRow> {
    return this.http.patch<PartConfigRow>(
      `${this.baseUrl}/partman/configs/${encodeURIComponent(parentTable)}`,
      input
    );
  }

  getPartitions(parentTable: string): Observable<PartitionChildRow[]> {
    return this.http.get<PartitionChildRow[]>(
      `${this.baseUrl}/partman/configs/${encodeURIComponent(parentTable)}/partitions`
    );
  }

  runMaintenance(
    input: MaintenanceInput = {}
  ): Observable<{ ok: boolean; parentTable: string | null; useProc: boolean }> {
    return this.http.post<{ ok: boolean; parentTable: string | null; useProc: boolean }>(
      `${this.baseUrl}/partman/maintenance`,
      input
    );
  }

  runPartitionData(
    parentTable: string,
    input: PartitionDataInput = {}
  ): Observable<{ ok: boolean; parentTable: string; loopCount: number }> {
    return this.http.post<{ ok: boolean; parentTable: string; loopCount: number }>(
      `${this.baseUrl}/partman/configs/${encodeURIComponent(parentTable)}/partition-data`,
      input
    );
  }

  undoPartition(
    parentTable: string,
    input: UndoPartitionInput
  ): Observable<{ ok: boolean; parentTable: string; loopCount: number }> {
    return this.http.post<{
      ok: boolean;
      parentTable: string;
      loopCount: number;
    }>(`${this.baseUrl}/partman/configs/${encodeURIComponent(parentTable)}/undo`, input);
  }
}
