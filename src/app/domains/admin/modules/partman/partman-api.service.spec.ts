import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PartmanApiService } from './partman-api.service';

describe('PartmanApiService', () => {
  let service: PartmanApiService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), PartmanApiService],
    });
    service = TestBed.inject(PartmanApiService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('fetches partition configs from /api/partman/configs', () => {
    let actual: unknown;
    service.getConfigs().subscribe((res) => {
      actual = res;
    });

    const req = httpMock.expectOne('/api/partman/configs');
    expect(req.request.method).toBe('GET');
    req.flush([{ parentTable: 'public.events', control: 'created_at' }]);
    expect(actual).toEqual([{ parentTable: 'public.events', control: 'created_at' }]);
  });

  it('posts createParent payload to /api/partman/configs', () => {
    service
      .createParent({
        parentTable: 'public.events',
        control: 'created_at',
        interval: '1 day',
        type: 'range',
        premake: 4,
      })
      .subscribe();

    const req = httpMock.expectOne('/api/partman/configs');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toMatchObject({
      parentTable: 'public.events',
      type: 'range',
      premake: 4,
    });
    req.flush({ created: true, parentTable: 'public.events' });
  });

  it('URL-encodes parentTable when calling undoPartition', () => {
    service
      .undoPartition('public.events', {
        loopCount: 1,
        keepTable: true,
        confirm: true,
        confirmTable: 'public.events',
      })
      .subscribe();

    const req = httpMock.expectOne('/api/partman/configs/public.events/undo');
    expect(req.request.method).toBe('POST');
    expect(req.request.body['confirm']).toBe(true);
    req.flush({ ok: true, parentTable: 'public.events', loopCount: 1 });
  });
});
